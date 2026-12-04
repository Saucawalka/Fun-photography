// Routes for signed-in users. Every query is scoped to req.user.
const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const { Booking, Payment, Review, Project, ProjectRating, ProjectComment, Enquiry, EnquiryReply, Message, Notification } = require('../models');
const requests = require('../services/requests');
const { HttpError } = require('../middleware/errors');
const { parse, schemas } = require('../middleware/validate');
const { createBooking, updateBooking } = require('../services/bookings');
const { sendMessage, markRead } = require('../services/chat');
const { notifyAdmins } = require('../services/notify');
const { sendMail } = require('../services/mail');
const payments = require('../services/payments');
const { buildInvoice } = require('../services/invoice');

const mine = async (Model, req) => {
  const row = await Model.findOne({ where: { id: parse(schemas.id, req.params.id), UserId: req.user.id } });
  if (!row) throw new HttpError(404, 'Not found.');
  return row;
};
const safeBooking = (b) => { const { adminNotes, ...rest } = b.toJSON(); return rest; };

router.use(['/bookings', '/reviews', '/projects', '/project-comments', '/requests', '/my', '/chat', '/notifications', '/payments'], requireAuth);

router.get('/bookings', async (req, res) => {
  const rows = await Booking.findAll({
    where: { UserId: req.user.id }, order: [['startsAt', 'DESC']],
    include: [{ model: Review, as: 'reviews' }],
  });
  const paid = await Payment.findAll({ where: { BookingId: rows.map((b) => b.id) }, order: [['id', 'ASC']] });
  res.json(rows.map((b) => {
    const { reviews, ...rest } = safeBooking(b);
    return { ...rest, review: reviews[0] || null, payment: payments.summary(b, paid.filter((p) => p.BookingId === b.id)) };
  }));
});

// The invoice is worked out from the booking and its payments, so it always shows the latest agreed price.
router.get('/bookings/:id/invoice', async (req, res) => res.json(await buildInvoice(await mine(Booking, req))));
router.post('/bookings/:id/pay', async (req, res) => {
  if (req.user.role === 'admin') throw new HttpError(403, 'Payments are made by clients.');
  res.status(201).json(await payments.startPayment(req.user, parse(schemas.id, req.params.id), parse(schemas.payStart, req.body)));
});
// The customer returns from the payment page; we ask Paystack what happened instead of trusting the browser.
router.post('/payments/verify', async (req, res) => {
  const payment = await payments.verifyPayment(parse(schemas.payVerify, req.body).reference, req.user);
  res.json({ status: payment.status, bookingId: payment.BookingId, amount: payment.amount });
});

router.post('/bookings', async (req, res) => {
  const { phone, ...data } = parse(schemas.booking, req.body);
  const booking = await createBooking({ ...data, userId: req.user.id });
  if (phone !== undefined) await req.user.update({ phone });
  await notifyAdmins({ type: 'booking', title: `New booking from ${req.user.name}`, body: `${booking.sessionName} (${booking.reference})`, link: '/admin/bookings' });
  const emailed = await sendMail({
    to: req.user.email, subject: `Booking request received: ${booking.reference}`,
    text: `Hello ${req.user.name},\n\nWe received your request for ${booking.sessionName} on ${booking.startsAt.toUTCString()}.\nReference: ${booking.reference}\nThe studio will confirm it shortly.`,
  });
  res.status(201).json({ ...safeBooking(booking), emailed });
});

router.post('/bookings/:id/cancel', async (req, res) => {
  const booking = await mine(Booking, req);
  if (!['pending', 'confirmed'].includes(booking.status) || booking.startsAt <= new Date()) throw new HttpError(400, 'This booking can no longer be cancelled.');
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

const openProject = async (req) => {
  const row = await Project.findOne({ where: { id: parse(schemas.id, req.params.id), published: true } });
  if (!row) throw new HttpError(404, 'Project not found.');
  return row;
};

// One rating per person per project. Rating again replaces it.
router.put('/projects/:id/rating', async (req, res) => {
  if (req.user.role === 'admin') throw new HttpError(403, 'Ratings come from clients, not the studio.');
  const project = await openProject(req);
  const { rating } = parse(schemas.rating, req.body);
  const [row, isNew] = await ProjectRating.findOrCreate({ where: { ProjectId: project.id, UserId: req.user.id }, defaults: { rating } });
  if (!isNew) await row.update({ rating });
  else await notifyAdmins({ type: 'rating', title: `${rating}-star rating for “${project.title}”`, body: req.user.name, link: '/admin/comments' });
  res.json({ rating });
});
router.delete('/projects/:id/rating', async (req, res) => {
  await ProjectRating.destroy({ where: { ProjectId: parse(schemas.id, req.params.id), UserId: req.user.id } });
  res.status(204).end();
});

router.post('/projects/:id/comments', async (req, res) => {
  const project = await openProject(req);
  const { body } = parse(schemas.comment, req.body);
  const isAdmin = req.user.role === 'admin';
  const row = await ProjectComment.create({ body, ProjectId: project.id, UserId: req.user.id, status: isAdmin ? 'approved' : 'pending' });
  if (!isAdmin) await notifyAdmins({ type: 'comment', title: `New comment on “${project.title}”`, body, link: '/admin/comments' });
  res.status(201).json(row);
});
router.delete('/project-comments/:id', async (req, res) => { await (await mine(ProjectComment, req)).destroy(); res.status(204).end(); });

// Negotiated booking terms. The service scopes every action to this customer.
router.get('/requests', async (req, res) => res.json(await requests.list({ UserId: req.user.id })));
router.post('/requests', async (req, res) => res.status(201).json(await requests.createRequest(req.user, parse(schemas.requestCreate, req.body))));
const asCustomer = (req) => {
  if (req.user.role === 'admin') throw new HttpError(400, 'Reply from the dashboard.');
  return parse(schemas.id, req.params.id);
};
router.post('/requests/:id/entries', async (req, res) => res.status(201).json(await requests.addEntry(asCustomer(req), req.user, parse(schemas.requestEntry, req.body))));
router.post('/requests/:id/accept', async (req, res) => res.json(await requests.accept(asCustomer(req), req.user, parse(schemas.requestAccept, req.body).entryId)));
router.post('/requests/:id/withdraw', async (req, res) => res.json(await requests.close(asCustomer(req), req.user)));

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
