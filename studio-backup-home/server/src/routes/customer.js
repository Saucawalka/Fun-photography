// Routes for signed-in users. Every query is scoped to req.user.
const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const { Booking, Review, Comment, Enquiry, EnquiryReply, Message, Notification, PortfolioItem } = require('../models');
const { HttpError } = require('../middleware/errors');
const { parse, schemas } = require('../middleware/validate');
const { createBooking, updateBooking } = require('../services/bookings');
const { sendMessage, markRead } = require('../services/chat');
const { notifyAdmins } = require('../services/notify');
const deals = require('../services/deals');
const { sendMail } = require('../services/mail');

const mine = async (Model, req) => {
  const row = await Model.findOne({ where: { id: parse(schemas.id, req.params.id), UserId: req.user.id } });
  if (!row) throw new HttpError(404, 'Not found.');
  return row;
};
const safeBooking = (b) => { const { adminNotes, ...rest } = b.toJSON(); return rest; };

router.use(['/invoices', '/bookings', '/reviews', '/comments', '/my', '/chat', '/notifications'], requireAuth);
router.use('/portfolio/:id/comments', requireAuth);

router.get('/bookings', async (req, res) => {
  const rows = await Booking.findAll({
    where: { UserId: req.user.id }, order: [['startsAt', 'DESC']],
    include: [{ model: Review, as: 'reviews' }],
  });
  res.json(rows.map((b) => {
    const { reviews, ...rest } = safeBooking(b);
    return { ...rest, review: reviews[0] || null };
  }));
});

router.post('/bookings', async (req, res) => {
  if (req.user.role === 'admin') throw new HttpError(400, 'Use the dashboard to book for a customer.');
  const { phone, ...data } = parse(schemas.booking, req.body);
  const booking = await createBooking({ ...data, userId: req.user.id });
  if (phone !== undefined) await req.user.update({ phone });
  const negotiating = booking.status === 'negotiating';
  await notifyAdmins({
    type: 'booking', title: negotiating ? `${req.user.name} made an offer` : `New booking from ${req.user.name}`,
    body: `${booking.sessionName} (${booking.reference})`, link: '/admin/bookings',
  });
  const emailed = await sendMail({
    to: req.user.email, subject: `Booking received: ${booking.reference}`,
    text: `Hello ${req.user.name},\n\nWe received your request for ${booking.sessionName} on ${booking.startsAt.toUTCString()}.\nReference: ${booking.reference}\n${negotiating ? 'The studio will reply to your offer shortly.' : 'Pay the deposit to secure your date.'}\nManage it here: ${require('../config/env').clientUrls[0]}/booking/${booking.reference}`,
  });
  res.status(201).json({ ...safeBooking(booking), emailed });
});

router.get('/bookings/ref/:reference', async (req, res) => {
  const booking = await Booking.findOne({ where: { reference: String(req.params.reference), UserId: req.user.id } });
  if (!booking) throw new HttpError(404, 'Booking not found.');
  res.json(await deals.detail(booking));
});

router.post('/bookings/:id/offers', async (req, res) => {
  const booking = await mine(Booking, req);
  await deals.customerOffer(booking, parse(schemas.offer, req.body));
  res.status(201).json(await deals.detail(await booking.reload()));
});
router.post('/bookings/:id/accept', async (req, res) => {
  const booking = await mine(Booking, req);
  const { offerId } = req.body || {};
  await deals.customerAccept(booking, offerId ? { offerId: parse(schemas.id, offerId) } : { listed: true });
  res.json(await deals.detail(await booking.reload()));
});
router.post('/bookings/:id/pay', async (req, res) => {
  const booking = await mine(Booking, req);
  res.json(await deals.startOnlinePayment(booking, req.user, parse(schemas.pay, req.body).kind));
});
router.post('/bookings/:id/pay/verify', async (req, res) => {
  const booking = await mine(Booking, req);
  const payment = await deals.verifyOnline(parse(schemas.verifyPayment, req.body).reference);
  if (payment.BookingId !== booking.id) throw new HttpError(404, 'Payment not found.');
  res.json(await deals.detail(await booking.reload()));
});
router.post('/bookings/:id/transfer', async (req, res) => {
  const booking = await mine(Booking, req);
  await deals.declareTransfer(booking, req.user, parse(schemas.transfer, req.body));
  res.status(201).json(await deals.detail(await booking.reload()));
});

// Customers see their own invoices; the owner can open any.
router.get('/invoices/:reference', async (req, res) => {
  const where = { reference: String(req.params.reference), ...(req.user.role === 'admin' ? {} : { UserId: req.user.id }) };
  const booking = await Booking.findOne({ where });
  if (!booking) throw new HttpError(404, 'Invoice not found.');
  res.json(await deals.invoiceFor(booking));
});

router.post('/bookings/:id/cancel', async (req, res) => {
  const booking = await mine(Booking, req);
  if (!['pending', 'negotiating', 'awaiting_payment', 'confirmed'].includes(booking.status) || booking.startsAt <= new Date()) throw new HttpError(400, 'This booking can no longer be cancelled.');
  const updated = await updateBooking(booking.id, { status: 'cancelled' });
  await notifyAdmins({ type: 'booking', title: `${req.user.name} cancelled a booking`, body: booking.reference, link: '/admin/bookings' });
  res.json(safeBooking(updated));
});

router.post('/reviews', async (req, res) => {
  const { bookingId, rating, comment } = parse(schemas.review, req.body);
  const booking = await Booking.findOne({ where: { id: bookingId, UserId: req.user.id } });
  if (!booking || booking.status !== 'completed') throw new HttpError(403, 'You can review a session once it is completed.');
  if (await Review.findOne({ where: { BookingId: bookingId } })) throw new HttpError(409, 'You have already reviewed this session.');
  const review = await Review.create({ BookingId: bookingId, UserId: req.user.id, rating, comment });
  await notifyAdmins({ type: 'review', title: `New ${rating}-star review to approve`, body: comment, link: '/admin/reviews' });
  res.status(201).json(review);
});

// Editing sends the review back for approval.
router.patch('/reviews/:id', async (req, res) => {
  const review = await mine(Review, req);
  await review.update({ ...parse(schemas.reviewOwn, req.body), status: 'pending', ownerReply: '', editedByStudio: false });
  await notifyAdmins({ type: 'review', title: 'An edited review needs approval', body: review.comment, link: '/admin/reviews' });
  res.json(review);
});
router.delete('/reviews/:id', async (req, res) => { await (await mine(Review, req)).destroy(); res.status(204).end(); });

router.post('/portfolio/:id/comments', async (req, res) => {
  const item = await PortfolioItem.findOne({ where: { id: parse(schemas.id, req.params.id), published: true } });
  if (!item) throw new HttpError(404, 'Work not found.');
  const { body } = parse(schemas.comment, req.body);
  const isAdmin = req.user.role === 'admin';
  const row = await Comment.create({ body, PortfolioItemId: item.id, UserId: req.user.id, status: isAdmin ? 'approved' : 'pending' });
  if (!isAdmin) await notifyAdmins({ type: 'comment', title: `New comment on “${item.title}”`, body, link: '/admin/comments' });
  res.status(201).json(row);
});
router.delete('/comments/:id', async (req, res) => { await (await mine(Comment, req)).destroy(); res.status(204).end(); });

router.get('/my/enquiries', async (req, res) => {
  res.json(await Enquiry.findAll({
    where: { UserId: req.user.id }, include: [{ model: EnquiryReply, as: 'replies' }], order: [['createdAt', 'DESC']],
  }));
});

router.get('/chat/messages', async (req, res) => {
  const rows = await Message.findAll({ where: { customerId: req.user.id }, order: [['id', 'DESC']], limit: 200 });
  res.json(rows.reverse());
});
router.post('/chat/messages', async (req, res) => {
  if (req.user.role === 'admin') throw new HttpError(400, 'Use the dashboard to reply to customers.');
  res.status(201).json(await sendMessage(req.user, parse(schemas.chat, req.body)));
});
router.post('/chat/read', async (req, res) => { await markRead(req.user); res.status(204).end(); });

router.get('/notifications', async (req, res) => {
  const where = { UserId: req.user.id };
  res.json({
    unread: await Notification.count({ where: { ...where, readAt: null } }),
    items: await Notification.findAll({ where, order: [['id', 'DESC']], limit: 30 }),
  });
});
router.post('/notifications/read', async (req, res) => {
  await Notification.update({ readAt: new Date() }, { where: { UserId: req.user.id, readAt: null } });
  res.status(204).end();
});
router.delete('/notifications/:id', async (req, res) => { await (await mine(Notification, req)).destroy(); res.status(204).end(); });

module.exports = router;
