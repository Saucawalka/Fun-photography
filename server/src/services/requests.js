// Negotiated bookings. Either side proposes terms; the OTHER side accepts the latest ones,
// and exactly what was accepted becomes the booking.
const { BookingRequest, RequestEntry, Booking, SessionType, User } = require('../models');
const { HttpError } = require('../middleware/errors');
const { lockedTransaction, assertNoOverlap, releaseSlot, newReference } = require('./bookings');
const { notifyAdmins, notifyUser } = require('./notify');
const { sendMail } = require('./mail');
const { quote } = require('./pricing');
const { getSettings } = require('./settings');

const MAX_OPEN = 5;
const include = [
  { model: RequestEntry, as: 'entries' },
  { model: User, as: 'User', attributes: ['id', 'name', 'email', 'phone'] },
  { model: Booking, as: 'Booking', attributes: ['id', 'reference', 'status'] },
];
const present = (row) => {
  const data = row.toJSON();
  data.entries.sort((a, b) => a.id - b.id);
  return data;
};
const list = async (where = {}) => (await BookingRequest.findAll({ where, include, order: [['updatedAt', 'DESC']], limit: 500 })).map(present);

const assertFuture = (proposal) => {
  if (proposal && proposal.startsAt <= new Date()) throw new HttpError(400, 'Choose a date and time in the future.');
};

async function findFor(id, actor, transaction) {
  const where = actor.role === 'admin' ? { id } : { id, UserId: actor.id };
  const row = await BookingRequest.findOne({ where, transaction, ...(transaction && { lock: transaction.LOCK.UPDATE }) });
  if (!row) throw new HttpError(404, 'Request not found.');
  return row;
}

async function tell(request, actor, title) {
  if (actor.role === 'admin') {
    await notifyUser(request.UserId, { type: 'request', title, body: request.title, link: '/account' });
    const user = await User.findByPk(request.UserId);
    await sendMail({ to: user.email, subject: `${title}: ${request.title}`, text: `${title}.\nSign in to your account to see the details.` });
  } else await notifyAdmins({ type: 'request', title: `${actor.name}: ${title}`, body: request.title, link: '/admin/requests' });
}

// A customer can open a negotiation about anything. The studio can open one about an existing booking,
// for example to offer a different price. Either way the other side has to agree.
async function createRequest(user, { title, sessionTypeId, bookingId, message, proposal, addOns = [] }) {
  const fromAdmin = user.role === 'admin';
  if (fromAdmin && !bookingId) throw new HttpError(400, 'Choose the booking you want to make an offer on.');
  if (fromAdmin && proposal.price === null) throw new HttpError(400, 'Enter the price you are offering.');
  assertFuture(proposal);
  const row = await lockedTransaction(async (transaction) => {
    let customerId = user.id;
    if (!fromAdmin && await BookingRequest.count({ where: { UserId: user.id, status: 'open' }, transaction }) >= MAX_OPEN) {
      throw new HttpError(429, 'You already have several open requests. Finish or withdraw one first.');
    }
    if (bookingId) {
      const booking = await Booking.findOne({ where: fromAdmin ? { id: bookingId } : { id: bookingId, UserId: user.id }, transaction });
      if (!booking || !['pending', 'confirmed'].includes(booking.status) || booking.startsAt <= new Date()) {
        throw new HttpError(400, 'The terms of this booking can no longer be changed.');
      }
      if (await BookingRequest.count({ where: { BookingId: bookingId, status: 'open' }, transaction })) {
        throw new HttpError(409, fromAdmin ? 'There is already an open negotiation for this booking. Continue it under Booking requests.' : 'There is already an open request for this booking. Continue it in your account.');
      }
      customerId = booking.UserId;
      sessionTypeId = booking.SessionTypeId;
    }
    if (sessionTypeId && !(await SessionType.findByPk(sessionTypeId, { transaction }))) throw new HttpError(400, 'Unknown session type.');
    // What the talk started from, worked out here from the price list so it cannot be altered from the browser.
    const items = !bookingId && sessionTypeId ? (await quote(sessionTypeId, addOns, transaction)).items : [];
    const created = await BookingRequest.create({
      title, UserId: customerId, SessionTypeId: sessionTypeId, BookingId: bookingId, waitingOn: fromAdmin ? 'customer' : 'studio',
      items: JSON.stringify(items),
    }, { transaction });
    await RequestEntry.create({ ...proposal, message, isProposal: true, fromAdmin, BookingRequestId: created.id }, { transaction });
    return created;
  });
  await tell(row, user, fromAdmin ? 'The studio made you a price offer' : 'new booking request');
  return present(await BookingRequest.findByPk(row.id, { include }));
}

async function addEntry(id, actor, { message, proposal }) {
  assertFuture(proposal);
  const fromAdmin = actor.role === 'admin';
  const row = await lockedTransaction(async (transaction) => {
    const request = await findFor(id, actor, transaction);
    if (request.status !== 'open') throw new HttpError(409, 'This request is closed.');
    if (await RequestEntry.count({ where: { BookingRequestId: id }, transaction }) >= 100) throw new HttpError(429, 'This conversation is full. Use live chat.');
    await RequestEntry.create({ ...(proposal || {}), message, isProposal: Boolean(proposal), fromAdmin, BookingRequestId: id }, { transaction });
    if (proposal) request.waitingOn = fromAdmin ? 'customer' : 'studio';
    request.changed('updatedAt', true);
    return request.save({ transaction });
  });
  const title = proposal ? (fromAdmin ? 'The studio suggested new terms' : 'suggested new terms') : (fromAdmin ? 'The studio sent a message about your request' : 'sent a message about a request');
  await tell(row, actor, title);
  return present(await BookingRequest.findByPk(id, { include }));
}

async function accept(id, actor, entryId) {
  const fromAdmin = actor.role === 'admin';
  const { depositPercent } = await getSettings();
  const result = await lockedTransaction(async (transaction) => {
    const request = await findFor(id, actor, transaction);
    if (request.status !== 'open') throw new HttpError(409, 'This request is closed.');
    const latest = await RequestEntry.findOne({ where: { BookingRequestId: id, isProposal: true }, order: [['id', 'DESC']], transaction });
    // The client names the terms it saw, so nobody can accept something that changed a moment ago.
    if (!latest || latest.id !== entryId) throw new HttpError(409, 'The terms have changed. Check the latest offer.');
    if (latest.fromAdmin === fromAdmin) throw new HttpError(403, 'The other side needs to accept these terms.');
    if (latest.price === null) throw new HttpError(400, 'These terms have no price yet. Suggest terms with a price.');
    assertFuture(latest);
    const agreed = {
      startsAt: latest.startsAt, durationMinutes: latest.durationMinutes, price: latest.price, currency: latest.currency, status: 'confirmed',
      ...(latest.location && { location: latest.location }), ...(latest.terms && { notes: latest.terms }),
    };
    let booking;
    if (request.BookingId) {
      booking = await Booking.findByPk(request.BookingId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!booking || !['pending', 'confirmed'].includes(booking.status)) throw new HttpError(409, 'The original booking is no longer active.');
      await assertNoOverlap(latest.startsAt, latest.durationMinutes, transaction, booking.id);
      if (+booking.startsAt !== +latest.startsAt) {
        await releaseSlot(booking.SlotId, transaction);
        agreed.SlotId = null;
      }
      await booking.update(agreed, { transaction });
    } else {
      await assertNoOverlap(latest.startsAt, latest.durationMinutes, transaction);
      booking = await Booking.create({
        notes: '', location: '', ...agreed, reference: newReference(), sessionName: request.title.slice(0, 100),
        UserId: request.UserId, SessionTypeId: request.SessionTypeId, lineItems: request.items || '[]', depositPercent,
      }, { transaction });
    }
    await request.update({ status: 'agreed', BookingId: booking.id }, { transaction });
    return request;
  });
  await tell(result, actor, fromAdmin ? 'Your booking terms are agreed' : 'accepted your terms');
  return present(await BookingRequest.findByPk(id, { include }));
}

async function close(id, actor, message = '') {
  const status = actor.role === 'admin' ? 'declined' : 'withdrawn';
  const row = await lockedTransaction(async (transaction) => {
    const request = await findFor(id, actor, transaction);
    if (request.status !== 'open') throw new HttpError(409, 'This request is already closed.');
    if (message) await RequestEntry.create({ message, fromAdmin: actor.role === 'admin', BookingRequestId: id }, { transaction });
    return request.update({ status }, { transaction });
  });
  await tell(row, actor, status === 'declined' ? 'The studio declined your request' : 'withdrew a request');
  return present(await BookingRequest.findByPk(id, { include }));
}

module.exports = { createRequest, addEntry, accept, close, list };
