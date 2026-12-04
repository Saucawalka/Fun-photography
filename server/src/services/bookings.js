const crypto = require('crypto');
const { Op } = require('sequelize');
const { db, Slot, SessionType, Booking, Setting } = require('../models');
const { HttpError } = require('../middleware/errors');
const { getSettings } = require('./settings');
const { quote } = require('./pricing');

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

async function assertNoOverlap(startsAt, minutes, transaction, ignoreBookingId = 0) {
  const nearby = await Booking.findAll({
    where: {
      id: { [Op.ne]: ignoreBookingId }, status: { [Op.ne]: 'cancelled' },
      startsAt: { [Op.between]: [new Date(+new Date(startsAt) - MAX_SESSION_MS), new Date(endOf(startsAt, minutes))] },
    },
    transaction,
  });
  if (nearby.some((other) => overlaps(startsAt, minutes, other))) throw new HttpError(409, 'That time overlaps another session. Choose another.');
}

async function claimSlot(slotId, sessionTypeId, minutes, transaction, ignoreBookingId = 0) {
  const slot = await Slot.findByPk(slotId, { transaction });
  if (!slot || slot.startsAt <= new Date()) throw new HttpError(409, 'That time is no longer available.');
  if (slot.SessionTypeId && slot.SessionTypeId !== sessionTypeId) throw new HttpError(400, 'That time is not offered for this session type.');
  await assertNoOverlap(slot.startsAt, minutes, transaction, ignoreBookingId);
  const [changed] = await Slot.update({ status: 'booked' }, { where: { id: slotId, status: 'open' }, transaction });
  if (!changed) throw new HttpError(409, 'That time has just been taken. Choose another.');
  return slot;
}

const releaseSlot = (slotId, transaction) => (slotId
  ? Slot.update({ status: 'open' }, { where: { id: slotId, status: 'booked' }, transaction })
  : null);

const newReference = () => `BK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

// Customers can only book packages with a fixed price straight away. A range, a "from" price or a quote is settled
// first by agreement (see requests.js). The studio can book anything for a customer and set the price afterwards.
async function createBooking({ userId, slotId, sessionTypeId, notes, addOns = [], location, status = 'pending', byStudio = false }) {
  const { bookingLocation, depositPercent } = await getSettings();
  return lockedTransaction(async (transaction) => {
    const priced = await quote(sessionTypeId, addOns, transaction);
    if (priced.estimate && !byStudio) {
      throw new HttpError(400, 'This price is agreed with the photographer first. Choose "Agree the price" to start.');
    }
    const { type } = priced;
    const slot = await claimSlot(slotId, type.id, priced.minutes, transaction);
    return Booking.create({
      reference: newReference(),
      UserId: userId, SlotId: slot.id, SessionTypeId: type.id, status, notes,
      startsAt: slot.startsAt, sessionName: type.name, durationMinutes: priced.minutes,
      price: priced.total, currency: type.currency, location: location || bookingLocation,
      lineItems: JSON.stringify(priced.items), depositPercent,
    }, { transaction });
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
    const restoring = wasCancelled && status !== 'cancelled';
    // A new time or length typed in directly (agreed with the client), rather than picked from open times.
    const moved = !slotId && rest.startsAt && +rest.startsAt !== +new Date(booking.startsAt);
    if (!moved) delete rest.startsAt;
    const minutes = rest.durationMinutes || booking.durationMinutes;
    const longer = minutes !== booking.durationMinutes;
    if (status === 'completed' && new Date(rest.startsAt || booking.startsAt) > new Date() && !slotId) {
      throw new HttpError(400, 'A session cannot be completed before it starts.');
    }
    if (slotId && slotId !== booking.SlotId) {
      if (status === 'cancelled') throw new HttpError(400, 'A cancelled booking cannot be rescheduled.');
      const slot = await claimSlot(slotId, booking.SessionTypeId, minutes, transaction, booking.id);
      if (!wasCancelled) await releaseSlot(booking.SlotId, transaction);
      rest.SlotId = slot.id;
      rest.startsAt = slot.startsAt;
    } else if (moved) {
      if (status !== 'cancelled') await assertNoOverlap(rest.startsAt, minutes, transaction, booking.id);
      if (!wasCancelled) await releaseSlot(booking.SlotId, transaction);
      rest.SlotId = null;
    } else if (restoring && booking.SlotId) {
      await claimSlot(booking.SlotId, booking.SessionTypeId, minutes, transaction, booking.id);
    } else if (restoring || (longer && status !== 'cancelled')) {
      if (restoring && new Date(booking.startsAt) <= new Date()) throw new HttpError(409, 'Choose a new time to restore this booking.');
      await assertNoOverlap(booking.startsAt, minutes, transaction, booking.id);
    }
    if (status === 'cancelled' && !wasCancelled) await releaseSlot(rest.SlotId === null ? null : booking.SlotId, transaction);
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

module.exports = {
  createBooking, updateBooking, deleteBooking, availableSlots, lockedTransaction, assertNoOverlap, releaseSlot, newReference,
};
