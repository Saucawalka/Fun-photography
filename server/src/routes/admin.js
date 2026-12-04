const router = require('express').Router();
const { Op } = require('sequelize');
const { requireAdmin } = require('../middleware/auth');
const {
  User, PortfolioItem, SessionType, Slot, Booking, Review, Enquiry, EnquiryReply, Message,
  Project, ProjectRating, ProjectComment, Promo, BookingRequest, AddOn, Testimonial, Payment,
} = require('../models');
const { HttpError } = require('../middleware/errors');
const { parse, schemas } = require('../middleware/validate');
const { createBooking, updateBooking, deleteBooking } = require('../services/bookings');
const { sendMessage, markRead } = require('../services/chat');
const { notifyUser } = require('../services/notify');
const { getSettings, saveSettings } = require('../services/settings');
const { sendMail } = require('../services/mail');
const analytics = require('../services/analytics');
const media = require('../services/media');
const requests = require('../services/requests');
const { projectCards, mediaOrder } = require('../services/projects');
const realtime = require('../services/realtime');
const payments = require('../services/payments');
const { buildInvoice } = require('../services/invoice');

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
  const project = await Project.findByPk(data.ProjectId);
  if (!project) throw new HttpError(400, 'Choose a project.');
  data.category = project.category;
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
  if (data.ProjectId || data.category) {
    const project = await Project.findByPk(data.ProjectId || item.ProjectId);
    if (!project) throw new HttpError(400, 'Choose a project.');
    data.category = project.category;
  }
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

// Projects
async function removeFiles(items) {
  for (const i of items) {
    if (i.publicId && !(await PortfolioItem.findOne({ where: { publicId: i.publicId } }))) await media.destroy(i.publicId, i.mediaType);
  }
}
router.get('/projects', async (_req, res) => res.json(await projectCards({ publishedOnly: false })));
router.get('/projects/:id', async (req, res) => {
  const project = await find(Project, req);
  const items = await PortfolioItem.findAll({ where: { ProjectId: project.id } });
  res.json({ ...project.toJSON(), media: items.sort(mediaOrder) });
});
router.post('/projects', async (req, res) => res.status(201).json(await Project.create(parse(schemas.projectCreate, req.body))));
router.patch('/projects/:id', async (req, res) => {
  const project = await find(Project, req);
  const data = parse(schemas.projectUpdate, req.body);
  if (data.coverId && !(await PortfolioItem.findOne({ where: { id: data.coverId, ProjectId: project.id } }))) throw new HttpError(400, 'Choose a cover from this project.');
  await project.update(data);
  if (data.category) await PortfolioItem.update({ category: data.category }, { where: { ProjectId: project.id } });
  res.json(project);
});
router.delete('/projects/:id', async (req, res) => {
  const project = await find(Project, req);
  const items = await PortfolioItem.findAll({ where: { ProjectId: project.id } });
  await PortfolioItem.destroy({ where: { ProjectId: project.id } });
  await project.destroy();
  await removeFiles(items);
  res.status(204).end();
});

// Project ratings can be viewed and removed, never created or changed by the studio.
readable('project-ratings', ProjectRating, { include: [who(), { model: Project, as: 'Project', attributes: ['id', 'title'] }] });
remove('project-ratings', ProjectRating);

// Promotions
const checkDates = ({ startsOn, endsOn }) => {
  if (startsOn && endsOn && endsOn < startsOn) throw new HttpError(400, 'The end date is before the start date.');
};
readable('promos', Promo);
router.post('/promos', async (req, res) => {
  const { upload, ...data } = parse(schemas.promoCreate, req.body);
  checkDates(data);
  if (upload) {
    const file = media.resolveUpload(upload, 'image');
    Object.assign(data, { imageUrl: file.url, publicId: file.publicId });
  }
  res.status(201).json(await Promo.create(data));
});
router.patch('/promos/:id', async (req, res) => {
  const promo = await find(Promo, req);
  const { upload, ...data } = parse(schemas.promoUpdate, req.body);
  checkDates({ startsOn: promo.startsOn, endsOn: promo.endsOn, ...data });
  const old = promo.publicId;
  if (upload) {
    const file = media.resolveUpload(upload, 'image');
    Object.assign(data, { imageUrl: file.url, publicId: file.publicId });
  } else if (data.imageUrl !== undefined && data.imageUrl !== promo.imageUrl) data.publicId = '';
  await promo.update(data);
  if (old && old !== promo.publicId) await media.destroy(old, 'image');
  res.json(promo);
});
router.delete('/promos/:id', async (req, res) => {
  const promo = await find(Promo, req);
  const { publicId } = promo;
  await promo.destroy();
  await media.destroy(publicId, 'image');
  res.status(204).end();
});

// Negotiated booking requests
router.get('/requests', async (_req, res) => res.json(await requests.list()));
router.post('/requests', async (req, res) => res.status(201).json(await requests.createRequest(req.user, parse(schemas.requestCreate, req.body))));
const rid = (req) => parse(schemas.id, req.params.id);
router.post('/requests/:id/entries', async (req, res) => res.status(201).json(await requests.addEntry(rid(req), req.user, parse(schemas.requestEntry, req.body))));
router.post('/requests/:id/accept', async (req, res) => res.json(await requests.accept(rid(req), req.user, parse(schemas.requestAccept, req.body).entryId)));
router.post('/requests/:id/decline', async (req, res) => res.json(await requests.close(rid(req), req.user, parse(schemas.requestDecline, req.body).message)));
remove('requests', BookingRequest);

// Session types
readable('session-types', SessionType, { order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
remove('session-types', SessionType);
router.post('/session-types', async (req, res) => res.status(201).json(await SessionType.create(parse(schemas.sessionTypeCreate, req.body))));
router.patch('/session-types/:id', async (req, res) => res.json(await (await find(SessionType, req)).update(parse(schemas.sessionTypeUpdate, req.body))));

// Extras (additional services, prints and albums)
readable('add-ons', AddOn, { order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
remove('add-ons', AddOn);
router.post('/add-ons', async (req, res) => res.status(201).json(await AddOn.create(parse(schemas.addOnCreate, req.body))));
router.patch('/add-ons/:id', async (req, res) => res.json(await (await find(AddOn, req)).update(parse(schemas.addOnUpdate, req.body))));

// Reviews the studio received elsewhere (WhatsApp, Instagram) and shows with the client's permission
readable('testimonials', Testimonial);
remove('testimonials', Testimonial);
router.post('/testimonials', async (req, res) => res.status(201).json(await Testimonial.create(parse(schemas.testimonialCreate, req.body))));
router.patch('/testimonials/:id', async (req, res) => res.json(await (await find(Testimonial, req)).update(parse(schemas.testimonialUpdate, req.body))));

// Payments: confirm a bank transfer, reject it, or record cash and transfers seen in the bank app.
router.get('/payments', async (_req, res) => {
  const rows = await Payment.findAll({
    order: [['id', 'DESC']], limit: 500,
    include: [who(), { model: Booking, as: 'Booking', attributes: ['id', 'reference', 'sessionName', 'price', 'currency'] }],
  });
  res.json(rows);
});
router.post('/payments/:id/confirm', async (req, res) => res.json(await payments.confirmTransfer(parse(schemas.id, req.params.id))));
router.post('/payments/:id/reject', async (req, res) => res.json(await payments.rejectTransfer(parse(schemas.id, req.params.id), parse(schemas.paymentReject, req.body).note)));
router.post('/bookings/:id/payments', async (req, res) => res.status(201).json(await payments.recordPayment(parse(schemas.id, req.params.id), parse(schemas.paymentRecord, req.body))));
router.get('/bookings/:id/invoice', async (req, res) => res.json(await buildInvoice(await find(Booking, req))));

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
router.get('/bookings', async (_req, res) => {
  const rows = await Booking.findAll({ include: [who()], order: [['startsAt', 'DESC']], limit: 500 });
  const paid = await Payment.findAll({ where: { BookingId: rows.map((b) => b.id) } });
  res.json(rows.map((b) => ({ ...b.toJSON(), payment: payments.summary(b, paid.filter((p) => p.BookingId === b.id)) })));
});
router.get('/bookings/:id', async (req, res) => res.json(await find(Booking, req, { include: [who()] })));
// Asks a client who has completed a session to review it. They get a notification and, if email is set up, an email.
router.post('/bookings/:id/review-request', async (req, res) => {
  const booking = await find(Booking, req);
  if (booking.status !== 'completed') throw new HttpError(400, 'Reviews can be requested once the session is completed.');
  if (await Review.findOne({ where: { BookingId: booking.id } })) throw new HttpError(409, 'This client has already reviewed the session.');
  const user = await User.findByPk(booking.UserId);
  const settings = await getSettings();
  await notifyUser(user.id, { type: 'review', title: 'How did we do? Leave a review', body: `${booking.sessionName} (${booking.reference})`, link: '/account' });
  const emailed = await sendMail({
    to: user.email, subject: `How was your session with ${settings.studioName}?`,
    text: `Hello ${user.name},\n\nThank you for choosing ${settings.studioName}. If you enjoyed your ${booking.sessionName}, a short review helps other people find us. Sign in and open My account to write it.\n`,
  });
  res.json({ sent: true, emailed });
});
router.post('/bookings', async (req, res) => {
  const data = parse(schemas.adminBooking, req.body);
  if (!(await User.findOne({ where: { id: data.userId, role: 'customer' } }))) throw new HttpError(400, 'Choose a customer.');
  const booking = await createBooking({ ...data, status: 'confirmed', byStudio: true });
  await notifyUser(booking.UserId, { type: 'booking', title: 'The studio booked a session for you', body: booking.reference, link: '/account' });
  res.status(201).json(booking);
});
router.patch('/bookings/:id', async (req, res) => {
  const before = await find(Booking, req);
  const booking = await updateBooking(before.id, parse(schemas.bookingUpdate, req.body));
  const moved = +new Date(before.startsAt) !== +new Date(booking.startsAt);
  // Anything the customer can see counts as a change they should hear about. Private notes do not.
  const edited = ['price', 'durationMinutes', 'location', 'notes', 'sessionName'].some((k) => before[k] !== booking[k]);
  if (before.status !== booking.status || moved || edited) {
    const title = moved ? 'Your session has a new time' : before.status !== booking.status ? `Your booking is ${booking.status}` : 'Your booking details were updated';
    await notifyUser(booking.UserId, { type: 'booking', title, body: `${booking.sessionName} (${booking.reference})`, link: '/account' });
    const user = await User.findByPk(booking.UserId);
    await sendMail({ to: user.email, subject: `${title}: ${booking.reference}`, text: `${booking.sessionName}\n${new Date(booking.startsAt).toUTCString()}\nPrice: ${booking.currency} ${booking.price}\nStatus: ${booking.status}` });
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
readable('comments', ProjectComment, { include: [who(), { model: Project, as: 'Project', attributes: ['id', 'title'] }] });
remove('comments', ProjectComment);
router.patch('/comments/:id', async (req, res) => {
  const row = await find(ProjectComment, req);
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
  const active = await Booking.findAll({ where: { UserId: user.id, status: { [Op.in]: ['pending', 'confirmed'] } } });
  for (const b of active) await updateBooking(b.id, { status: 'cancelled' }); // frees their times
  realtime.disconnectUser(user.id);
  await user.destroy();
  res.status(204).end();
});

module.exports = router;
