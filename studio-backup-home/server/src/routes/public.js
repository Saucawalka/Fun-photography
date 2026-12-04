// Routes that work without signing in.
const crypto = require('crypto');
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { PortfolioItem, SessionType, AddOn, Payment, Review, Comment, User, Booking, Enquiry, PageView } = require('../models');
const { HttpError } = require('../middleware/errors');
const { parse, schemas } = require('../middleware/validate');
const { getSettings } = require('../services/settings');
const { notifyAdmins } = require('../services/notify');
const mail = require('../services/mail');
const { availableSlots } = require('../services/bookings');
const paystack = require('../services/paystack');
const deals = require('../services/deals');

const formLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: () => env.isTest, message: { error: 'You have sent several enquiries. Try again in an hour.' },
});
const viewLimiter = rateLimit({ windowMs: 60 * 1000, limit: 90, skip: () => env.isTest, legacyHeaders: false });

const firstName = (name) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest.at(-1)[0]}.` : first;
};

router.get('/settings', async (_req, res) => res.json({ ...(await getSettings()), emailEnabled: mail.enabled, onlinePayments: paystack.enabled() }));

router.get('/portfolio', async (_req, res) => {
  const items = await PortfolioItem.findAll({
    where: { published: true }, order: [['sortOrder', 'ASC'], ['id', 'DESC']], attributes: { exclude: ['publicId'] },
  });
  res.json(items);
});

router.get('/portfolio/:id/comments', async (req, res) => {
  const itemId = parse(schemas.id, req.params.id);
  if (!(await PortfolioItem.findOne({ where: { id: itemId, published: true } }))) throw new HttpError(404, 'Work not found.');
  const rows = await Comment.findAll({
    where: { PortfolioItemId: itemId, status: 'approved' }, order: [['createdAt', 'ASC']],
    include: [{ model: User, as: 'User', attributes: ['name', 'role'] }],
  });
  res.json(rows.map((c) => ({
    id: c.id, body: c.body, createdAt: c.createdAt, editedByStudio: c.editedByStudio,
    author: firstName(c.User.name), fromStudio: c.User.role === 'admin',
  })));
});

router.get('/session-types', async (_req, res) => res.json(await SessionType.findAll({ where: { active: true }, order: [['sortOrder', 'ASC'], ['price', 'ASC']] })));
router.get('/add-ons', async (_req, res) => res.json(await AddOn.findAll({ where: { active: true }, order: [['sortOrder', 'ASC'], ['id', 'ASC']] })));

// Paystack calls this when a payment succeeds, even if the customer closed the tab. The signature proves it came from Paystack,
// and the payment is then checked with Paystack again before any money is recorded.
router.post('/webhooks/paystack', async (req, res) => {
  if (!paystack.validSignature(req.rawBody, req.headers['x-paystack-signature'])) return res.status(401).end();
  const reference = req.body?.data?.reference;
  if (req.body?.event === 'charge.success' && reference && await Payment.findOne({ where: { reference, method: 'paystack' } })) {
    try { await deals.verifyOnline(reference); } catch (err) { console.error('Webhook verify failed:', err.message); return res.status(500).end(); }
  }
  res.status(200).end();
});

router.get('/availability', async (req, res) => {
  const type = req.query.sessionTypeId ? await SessionType.findByPk(parse(schemas.id, req.query.sessionTypeId)) : null;
  res.json(await availableSlots(type));
});

router.get('/reviews', async (_req, res) => {
  const rows = await Review.findAll({
    where: { status: 'approved' }, order: [['createdAt', 'DESC']],
    include: [{ model: User, as: 'User', attributes: ['name'] }, { model: Booking, as: 'Booking', attributes: ['sessionName'] }],
  });
  const distribution = [1, 2, 3, 4, 5].map((n) => rows.filter((r) => r.rating === n).length);
  res.json({
    count: rows.length,
    average: rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : 0,
    distribution,
    reviews: rows.map((r) => ({
      id: r.id, rating: r.rating, comment: r.comment, ownerReply: r.ownerReply, editedByStudio: r.editedByStudio,
      createdAt: r.createdAt, author: firstName(r.User.name), session: r.Booking.sessionName,
    })),
  });
});

router.post('/enquiries', formLimiter, async (req, res) => {
  const { website, ...data } = parse(schemas.enquiry, req.body);
  if (website) return res.status(201).json({ received: true }); // honeypot field: only bots fill it in
  // Link to an account only when the signed-in user's own email is used.
  const UserId = req.user && req.user.email === data.email ? req.user.id : null;
  const row = await Enquiry.create({ ...data, UserId });
  await notifyAdmins({ type: 'enquiry', title: `New enquiry from ${row.name}`, body: row.subject, link: '/admin/enquiries' });
  res.status(201).json({ received: true, linked: Boolean(UserId) });
});

router.post('/analytics/view', viewLimiter, async (req, res) => {
  const { path } = parse(schemas.pageView, req.body);
  const bot = /bot|crawl|spider|preview/i.test(req.headers['user-agent'] || '');
  if (!bot && req.user?.role !== 'admin' && !path.startsWith('/admin')) {
    const day = new Date().toISOString().slice(0, 10);
    const visitor = crypto.createHmac('sha256', env.jwtSecret).update(`${day}|${req.ip}|${req.headers['user-agent']}`).digest('hex');
    await PageView.create({ path, visitor, day });
  }
  res.status(204).end();
});

module.exports = router;
