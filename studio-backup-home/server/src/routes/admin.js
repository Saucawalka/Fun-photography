const router = require('express').Router();
const { Op } = require('sequelize');
const { requireAdmin } = require('../middleware/auth');
const {
  User, PortfolioItem, SessionType, AddOn, Offer, Payment, Slot, Booking, Review, Comment, Enquiry, EnquiryReply, Message,
} = require('../models');
const { HttpError } = require('../middleware/errors');
const { parse, schemas } = require('../middleware/validate');
const { createBooking, updateBooking, deleteBooking } = require('../services/bookings');
const { sendMessage, markRead } = require('../services/chat');
const { notifyUser } = require('../services/notify');
const { getSettings, saveSettings } = require('../services/settings');
const { sendMail } = require('../services/mail');
const deals = require('../services/deals');
const { loadPriceList, bookingPolicy } = require('../data/priceList');
const analytics = require('../services/analytics');
const media = require('../services/media');
const realtime = require('../services/realtime');

router.use(requireAdmin); // everything below is owner-only

const find = async (Model, req, options) => {
  const row = await Model.findByPk(parse(schemas.id, req.params.id), options);
  if (!row) throw new HttpError(404, 'Not found.');
  return row;
};
const who = (as = 'User') => ({ model: User, as, attributes: ['id', 'name', 'email', 'phone'] });
const newest = [['createdAt', 'DESC']];

// Standard list and read-one endpoints.
function readable(path, Model, options = {}) {
  router.get(`/${path}`, async (_req, res) => res.json(await Model.findAll({ order: newest, limit: 500, ...options })));
  router.get(`/${path}/:id`, async (req, res) => res.json(await find(Model, req, { include: options.include })));
}
const remove = (path, Model) => router.delete(`/${path}/:id`, async (req, res) => { await (await find(Model, req)).destroy(); res.status(204).end(); });

router.get('/analytics', async (req, res) => res.json(await analytics(Math.min(Math.max(Number(req.query.days) || 30, 7), 365))));

router.get('/settings', async (_req, res) => res.json(await getSettings()));
router.put('/settings', async (req, res) => res.json(await saveSettings(parse(schemas.settings, req.body))));

// Portfolio
// Verifies a signed upload that is not a portfolio item (the portrait).
router.post('/media/resolve', (req, res) => res.json(media.resolveUpload(parse(schemas.upload, req.body), 'image')));
router.get('/media/status', (_req, res) => res.json({ cloudinary: media.enabled() }));
router.post('/media/sign', (req, res) => res.json(media.signUpload(parse(schemas.sign, req.body).resourceType)));
readable('portfolio', PortfolioItem, { order: [['sortOrder', 'ASC'], ['id', 'DESC']] });
router.post('/portfolio', async (req, res) => {
  const { upload, ...data } = parse(schemas.portfolioCreate, req.body);
  if (upload) Object.assign(data, media.resolveUpload(upload, data.mediaType));
  res.status(201).json(await PortfolioItem.create(data));
});
router.patch('/portfolio/:id', async (req, res) => {
  const item = await find(PortfolioItem, req);
  const { upload, ...data } = parse(schemas.portfolioUpdate, req.body);
  const old = { publicId: item.publicId, mediaType: item.mediaType };
  const type = data.mediaType || item.mediaType;
  if (upload) Object.assign(data, media.resolveUpload(upload, type));
  else if (data.url && data.url !== item.url) data.publicId = '';
  else if (type !== item.mediaType) throw new HttpError(400, 'Provide a new file or address when changing the media type.');
  await item.update(data);
  if (old.publicId && old.publicId !== item.publicId) await media.destroy(old.publicId, old.mediaType);
  res.json(item);
});
router.delete('/portfolio/:id', async (req, res) => {
  const item = await find(PortfolioItem, req);
  const { publicId, mediaType } = item;
  await item.destroy();
  if (publicId && !(await PortfolioItem.findOne({ where: { publicId } }))) await media.destroy(publicId, mediaType);
  res.status(204).end();
});

// Session types
readable('session-types', SessionType, { order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
remove('session-types', SessionType);
router.post('/session-types', async (req, res) => res.status(201).json(await SessionType.create(parse(schemas.sessionTypeCreate, req.body))));
router.patch('/session-types/:id', async (req, res) => res.json(await (await find(SessionType, req)).update(parse(schemas.sessionTypeUpdate, req.body))));

// Add-ons and the one-click price list
readable('add-ons', AddOn, { order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
remove('add-ons', AddOn);
router.post('/add-ons', async (req, res) => res.status(201).json(await AddOn.create(parse(schemas.addOnCreate, req.body))));
router.patch('/add-ons/:id', async (req, res) => res.json(await (await find(AddOn, req)).update(parse(schemas.addOnUpdate, req.body))));
router.post('/price-list/load', async (_req, res) => {
  const result = await loadPriceList({ SessionType, AddOn });
  const settings = await getSettings();
  if (settings.bookingPolicy.startsWith('Requests are held for you')) await saveSettings({ bookingPolicy });
  res.json(result);
});

// Availability
readable('slots', Slot, { where: { startsAt: { [Op.gt]: new Date(0) } }, order: [['startsAt', 'DESC']], limit: 2000 });
router.post('/slots', async (req, res) => {
  const { startsAt, SessionTypeId } = parse(schemas.slotsCreate, req.body);
  if (SessionTypeId && !(await SessionType.findByPk(SessionTypeId))) throw new HttpError(400, 'Unknown session type.');
  let created = 0;
  let skipped = 0;
  for (const when of startsAt) {
    if (when <= new Date()) { skipped += 1; continue; }
    const [, isNew] = await Slot.findOrCreate({ where: { startsAt: when }, defaults: { SessionTypeId } });
    if (isNew) created += 1; else skipped += 1;
  }
  res.status(201).json({ created, skipped });
});
router.patch('/slots/:id', async (req, res) => {
  const slot = await find(Slot, req);
  if (slot.status === 'booked') throw new HttpError(409, 'This time is booked. Reschedule or cancel the booking instead.');
  const data = parse(schemas.slotUpdate, req.body);
  // Conditional update so an edit cannot overwrite a booking made a moment ago.
  const [changed] = await Slot.update(data, { where: { id: slot.id, status: { [Op.ne]: 'booked' } } });
  if (!changed) throw new HttpError(409, 'This time has just been booked.');
  res.json(await slot.reload());
});
router.delete('/slots/:id', async (req, res) => {
  const slot = await find(Slot, req);
  const removed = await Slot.destroy({ where: { id: slot.id, status: { [Op.ne]: 'booked' } } });
  if (!removed) throw new HttpError(409, 'This time is booked. Cancel the booking first.');
  res.status(204).end();
});

// Bookings
readable('bookings', Booking, { include: [who(), { model: Offer, as: 'offers' }, { model: Payment, as: 'payments' }], order: [['startsAt', 'DESC'], [{ model: Offer, as: 'offers' }, 'id', 'ASC']] });
router.post('/bookings/:id/offers', async (req, res) => {
  const booking = await find(Booking, req);
  await deals.studioRespond(booking, parse(schemas.adminOffer, req.body));
  res.json(await deals.detail(await booking.reload()));
});
router.post('/bookings/:id/payments', async (req, res) => {
  const booking = await find(Booking, req);
  if (booking.status === 'cancelled') throw new HttpError(400, 'This booking is cancelled.');
  await deals.recordPayment(booking, parse(schemas.adminPayment, req.body));
  res.status(201).json(await deals.detail(await booking.reload()));
});
router.patch('/payments/:id', async (req, res) => {
  const payment = await find(Payment, req);
  await deals.reviewPayment(payment, parse(schemas.paymentUpdate, req.body).status);
  res.json(await deals.detail(await Booking.findByPk(payment.BookingId)));
});
router.post('/bookings', async (req, res) => {
  const data = parse(schemas.adminBooking, req.body);
  if (!(await User.findOne({ where: { id: data.userId, role: 'customer' } }))) throw new HttpError(400, 'Choose a customer.');
  const booking = await createBooking({ ...data, status: 'confirmed' });
  await notifyUser(booking.UserId, { type: 'booking', title: 'The studio booked a session for you', body: booking.reference, link: '/account' });
  res.status(201).json(booking);
});
router.patch('/bookings/:id', async (req, res) => {
  const before = await find(Booking, req);
  const changes = parse(schemas.bookingUpdate, req.body);
  const booking = await updateBooking(before.id, changes);
  if (changes.price !== undefined) await booking.update({ paymentStatus: booking.amountPaid >= booking.price && booking.price > 0 ? 'paid' : booking.amountPaid > 0 ? 'partial' : 'unpaid' });
  const moved = +new Date(before.startsAt) !== +new Date(booking.startsAt);
  if (before.status !== booking.status || moved) {
    const title = moved ? 'Your session has a new time' : `Your booking is ${booking.status}`;
    await notifyUser(booking.UserId, { type: 'booking', title, body: `${booking.sessionName} (${booking.reference})`, link: '/account' });
    const user = await User.findByPk(booking.UserId);
    await sendMail({ to: user.email, subject: `${title}: ${booking.reference}`, text: `${booking.sessionName}\n${new Date(booking.startsAt).toUTCString()}\nStatus: ${booking.status}` });
  }
  res.json(booking);
});
router.delete('/bookings/:id', async (req, res) => { await deleteBooking(parse(schemas.id, req.params.id)); res.status(204).end(); });

// Reviews: the owner moderates and replies, but cannot invent reviews or change a customer's star rating.
readable('reviews', Review, { include: [who(), { model: Booking, as: 'Booking', attributes: ['reference', 'sessionName'] }] });
remove('reviews', Review);
router.patch('/reviews/:id', async (req, res) => {
  const review = await find(Review, req);
  const data = parse(schemas.reviewAdmin, req.body);
  if (data.comment !== undefined && data.comment !== review.comment) data.editedByStudio = true; // disclosed publicly
  const was = review.status;
  await review.update(data);
  if (was !== review.status) await notifyUser(review.UserId, { type: 'review', title: `Your review was ${review.status}`, link: '/account' });
  res.json(review);
});

// Comments
readable('comments', Comment, { include: [who(), { model: PortfolioItem, as: 'PortfolioItem', attributes: ['id', 'title'] }] });
remove('comments', Comment);
router.patch('/comments/:id', async (req, res) => {
  const row = await find(Comment, req);
  const data = parse(schemas.commentAdmin, req.body);
  if (data.body !== undefined && data.body !== row.body && row.UserId !== req.user.id) data.editedByStudio = true;
  res.json(await row.update(data));
});

// Enquiries
readable('enquiries', Enquiry, { include: [{ model: EnquiryReply, as: 'replies' }] });
remove('enquiries', Enquiry);
router.post('/enquiries', async (req, res) => res.status(201).json(await Enquiry.create(parse(schemas.enquiryAdminCreate, req.body))));
router.patch('/enquiries/:id', async (req, res) => {
  const row = await find(Enquiry, req);
  const data = parse(schemas.enquiryUpdate, req.body);
  if (data.email && data.email !== row.email) data.UserId = null; // never move a thread onto another person's account
  res.json(await row.update(data));
});
router.post('/enquiries/:id/replies', async (req, res) => {
  const row = await find(Enquiry, req);
  const { body } = parse(schemas.reply, req.body);
  const emailed = await sendMail({ to: row.email, subject: `Re: ${row.subject}`, text: body });
  const reply = await EnquiryReply.create({ body, emailed, EnquiryId: row.id });
  await row.update({ status: 'replied' });
  if (row.UserId) await notifyUser(row.UserId, { type: 'enquiry', title: 'The studio replied to your enquiry', body: row.subject, link: '/account' });
  res.status(201).json({ ...reply.toJSON(), visibleInAccount: Boolean(row.UserId) });
});
router.patch('/enquiry-replies/:id', async (req, res) => res.json(await (await find(EnquiryReply, req)).update(parse(schemas.reply, req.body))));
remove('enquiry-replies', EnquiryReply);

// Chat
router.get('/chats', async (_req, res) => {
  const customers = await User.findAll({ where: { role: 'customer' }, attributes: ['id', 'name', 'email'] });
  const messages = await Message.findAll({ order: [['id', 'DESC']], limit: 5000 });
  const threads = customers.map((c) => {
    const own = messages.filter((m) => m.customerId === c.id);
    return { customer: c, last: own[0] || null, unread: own.filter((m) => !m.fromAdmin && !m.readAt).length };
  });
  threads.sort((a, b) => (b.last?.id || 0) - (a.last?.id || 0));
  res.json(threads);
});
router.get('/chats/:id/messages', async (req, res) => {
  const rows = await Message.findAll({ where: { customerId: parse(schemas.id, req.params.id) }, order: [['id', 'DESC']], limit: 200 });
  res.json(rows.reverse());
});
router.post('/chats/:id/messages', async (req, res) => {
  const { body } = parse(schemas.chat, req.body);
  res.status(201).json(await sendMessage(req.user, { body, customerId: parse(schemas.id, req.params.id) }));
});
router.post('/chats/:id/read', async (req, res) => { await markRead(req.user, parse(schemas.id, req.params.id)); res.status(204).end(); });
router.patch('/messages/:id', async (req, res) => {
  const row = await find(Message, req);
  await row.update({ body: parse(schemas.chat, req.body).body, edited: true });
  realtime.toAdmins('chat:updated', row.toJSON());
  realtime.toUser(row.customerId, 'chat:updated', row.toJSON());
  res.json(row);
});
router.delete('/messages/:id', async (req, res) => {
  const row = await find(Message, req);
  const payload = { id: row.id, customerId: row.customerId };
  await row.destroy();
  realtime.toAdmins('chat:deleted', payload);
  realtime.toUser(payload.customerId, 'chat:deleted', payload);
  res.status(204).end();
});

// Customer accounts
const safeUser = ['id', 'name', 'email', 'phone', 'disabled', 'createdAt'];
router.get('/users', async (_req, res) => res.json(await User.findAll({ where: { role: 'customer' }, attributes: safeUser, order: newest })));
const customer = async (req) => {
  const user = await find(User, req);
  if (user.role !== 'customer') throw new HttpError(404, 'Not found.');
  return user;
};
router.patch('/users/:id', async (req, res) => {
  const user = await customer(req);
  await user.update(parse(schemas.userAdmin, req.body));
  if (user.disabled) realtime.disconnectUser(user.id);
  res.json(Object.fromEntries(safeUser.map((k) => [k, user[k]])));
});
router.delete('/users/:id', async (req, res) => {
  const user = await customer(req);
  const active = await Booking.findAll({ where: { UserId: user.id, status: { [Op.in]: ['pending', 'negotiating', 'awaiting_payment', 'confirmed'] } } });
  for (const b of active) await updateBooking(b.id, { status: 'cancelled' }); // frees their times
  realtime.disconnectUser(user.id);
  await user.destroy();
  res.status(204).end();
});

module.exports = router;
