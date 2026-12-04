const crypto = require('crypto');
const { Op } = require('sequelize');
const { db, Slot, SessionType, AddOn, Booking, Offer, Setting } = require('../models');
const { HttpError } = require('../middleware/errors');
const { getSettings } = require('./settings');
const { notifyUser } = require('./notify');

const MAX_SESSION_MS = 1440 * 60000;
const endOf = (start, minutes) => +new Date(start) + minutes * 60000;
const overlaps = (start, minutes, b) => +new Date(start) < endOf(b.startsAt, b.durationMinutes) && +new Date(b.startsAt) < endOf(start, minutes);

// Bookings change one at a time: each transaction first locks this row. Without it, two requests
// for different but overlapping times could both pass the overlap check.
// SQLite (tests only) has no row locks, so there the requests are queued in memory instead.
let queue = Promise.resolve();
async function lockedTransaction(work) {
  const run = async () => {
    await Setting.findOrCreate({ where: { key: 'bookingLock' }, defaults: { value: '0' } });
    return db.transaction(async (transaction) => {
      await Setting.findByPk('bookingLock', { transaction, lock: transaction.LOCK.UPDATE });
      return work(transaction);
    });
  };
  if (db.getDialect() !== 'sqlite') return run();
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

async function claimSlot(slotId, sessionTypeId, minutes, transaction, ignoreBookingId = 0) {
  const slot = await Slot.findByPk(slotId, { transaction });
  if (!slot || slot.startsAt <= new Date()) throw new HttpError(409, 'That time is no longer available.');
  if (slot.SessionTypeId && slot.SessionTypeId !== sessionTypeId) throw new HttpError(400, 'That time is not offered for this session type.');
  const nearby = await Booking.findAll({
    where: {
      id: { [Op.ne]: ignoreBookingId }, status: { [Op.ne]: 'cancelled' },
      startsAt: { [Op.between]: [new Date(+slot.startsAt - MAX_SESSION_MS), new Date(endOf(slot.startsAt, minutes))] },
    },
    transaction,
  });
  if (nearby.some((other) => overlaps(slot.startsAt, minutes, other))) throw new HttpError(409, 'That time overlaps another session. Choose another.');
  const [changed] = await Slot.update({ status: 'booked' }, { where: { id: slotId, status: 'open' }, transaction });
  if (!changed) throw new HttpError(409, 'That time has just been taken. Choose another.');
  return slot;
}

const releaseSlot = (slotId, transaction) => (slotId
  ? Slot.update({ status: 'open' }, { where: { id: slotId, status: 'booked' }, transaction })
  : null);

const HOLD_MS = 48 * 3600000; // unpaid and negotiating bookings keep their time this long after the last activity
const holdUntil = () => new Date(Date.now() + HOLD_MS);

// Prices the extras a customer ticked. Extras the studio quotes case by case are listed at 0 and force an offer.
async function priceAddOns(requested, transaction) {
  const rows = requested.length ? await AddOn.findAll({ where: { id: requested.map((r) => r.id), active: true }, transaction }) : [];
  const lines = requested.map((r) => {
    const row = rows.find((a) => a.id === r.id);
    if (!row) throw new HttpError(400, 'One of the extras you chose is no longer available.');
    const qty = row.quoted ? 1 : r.qty;
    return { id: row.id, name: row.name, qty, price: row.quoted ? 0 : row.price, quoted: row.quoted, priceNote: row.priceNote };
  });
  return { lines, total: lines.reduce((sum, l) => sum + l.price * l.qty, 0), hasQuoted: lines.some((l) => l.quoted) };
}

const needsQuote = (type, extras) => type.priceType !== 'fixed' || extras.hasQuoted;

// status: pass 'confirmed' for bookings the owner makes. Otherwise it follows the customer's choice:
// an offer starts a negotiation, a listed price goes straight to payment.
async function createBooking({ userId, slotId, sessionTypeId, notes, status, addOns = [], offer }) {
  const { bookingLocation, depositPercent } = await getSettings();
  return lockedTransaction(async (transaction) => {
    const type = await SessionType.findByPk(sessionTypeId, { transaction });
    if (!type || !type.active) throw new HttpError(400, 'That package is not available.');
    const extras = await priceAddOns(addOns, transaction);
    const listPrice = type.price + extras.total;
    let final = status;
    if (!final) {
      if (offer) final = 'negotiating';
      else if (needsQuote(type, extras)) throw new HttpError(400, 'This package or extra is priced with the studio. Send an offer to get started.');
      else final = listPrice > 0 ? 'awaiting_payment' : 'confirmed';
    }
    const slot = await claimSlot(slotId, type.id, type.durationMinutes, transaction);
    const booking = await Booking.create({
      reference: `BK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      UserId: userId, SlotId: slot.id, SessionTypeId: type.id, status: final, notes,
      startsAt: slot.startsAt, sessionName: type.name, durationMinutes: type.durationMinutes,
      price: listPrice, listPrice, addOns: extras.lines, depositPercent, currency: type.currency, location: bookingLocation,
      holdExpiresAt: ['negotiating', 'awaiting_payment'].includes(final) ? holdUntil() : null,
    }, { transaction });
    if (offer) await Offer.create({ BookingId: booking.id, from: 'customer', amount: offer.amount, message: offer.message }, { transaction });
    return booking;
  });
}

// Handles status changes and rescheduling together, keeping slot availability consistent.
async function updateBooking(bookingId, changes) {
  return lockedTransaction(async (transaction) => {
    const booking = await Booking.findByPk(bookingId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!booking) throw new HttpError(404, 'Booking not found.');
    const { slotId, ...rest } = changes;
    const status = rest.status || booking.status;
    const wasCancelled = booking.status === 'cancelled';
    if (status === 'completed' && new Date(booking.startsAt) > new Date() && !slotId) {
      throw new HttpError(400, 'A session cannot be completed before it starts.');
    }
    if (slotId && slotId !== booking.SlotId) {
      if (status === 'cancelled') throw new HttpError(400, 'A cancelled booking cannot be rescheduled.');
      const slot = await claimSlot(slotId, booking.SessionTypeId, booking.durationMinutes, transaction, booking.id);
      if (!wasCancelled) await releaseSlot(booking.SlotId, transaction);
      rest.SlotId = slot.id;
      rest.startsAt = slot.startsAt;
    } else if (wasCancelled && status !== 'cancelled') {
      if (!booking.SlotId) throw new HttpError(409, 'Choose a new time to restore this booking.');
      await claimSlot(booking.SlotId, booking.SessionTypeId, booking.durationMinutes, transaction, booking.id);
    }
    if (status === 'cancelled' && !wasCancelled) await releaseSlot(booking.SlotId, transaction);
    return booking.update(rest, { transaction });
  });
}

async function deleteBooking(bookingId) {
  return lockedTransaction(async (transaction) => {
    const booking = await Booking.findByPk(bookingId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!booking) throw new HttpError(404, 'Booking not found.');
    if (booking.status !== 'cancelled') await releaseSlot(booking.SlotId, transaction);
    await booking.destroy({ transaction });
  });
}

// Open times that would not clash with an existing booking for a session of this length.
async function availableSlots(type) {
  const where = { status: 'open', startsAt: { [Op.gt]: new Date() } };
  if (type) where[Op.or] = [{ SessionTypeId: null }, { SessionTypeId: type.id }];
  const [slots, active] = await Promise.all([
    Slot.findAll({ where, order: [['startsAt', 'ASC']], limit: 1000, attributes: ['id', 'startsAt', 'SessionTypeId'] }),
    Booking.findAll({ where: { status: { [Op.ne]: 'cancelled' }, startsAt: { [Op.gt]: new Date(Date.now() - MAX_SESSION_MS) } }, attributes: ['startsAt', 'durationMinutes'] }),
  ]);
  return slots.filter((s) => !active.some((b) => overlaps(s.startsAt, type ? type.durationMinutes : 1, b)));
}

// Cancels bookings whose hold ran out before any money arrived, so their times open up again.
async function releaseExpiredHolds() {
  const stale = await Booking.findAll({ where: { status: { [Op.in]: ['negotiating', 'awaiting_payment'] }, amountPaid: 0, holdExpiresAt: { [Op.lt]: new Date() } } });
  for (const b of stale) {
    await updateBooking(b.id, { status: 'cancelled' });
    await notifyUser(b.UserId, { type: 'booking', title: 'Your held time was released', body: `${b.sessionName} (${b.reference}) was not paid for in time.`, link: `/booking/${b.reference}` });
  }
  return stale.length;
}

module.exports = { createBooking, updateBooking, deleteBooking, availableSlots, releaseExpiredHolds, lockedTransaction, needsQuote, holdUntil, priceAddOns };
