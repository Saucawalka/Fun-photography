// Browsing is open to everyone: the gallery, prices, reviews and enquiries. Booking, paying, rating and commenting need sign-in.
const crypto = require('crypto');
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const {
  PortfolioItem, Project, ProjectRating, ProjectComment, Promo, SessionType, AddOn, Testimonial, Review, User, Booking, Enquiry, PageView,
} = require('../models');
const { projectCards, mediaOrder, average } = require('../services/projects');
const { HttpError } = require('../middleware/errors');
const { requireAuth } = require('../middleware/auth');
const { parse, schemas } = require('../middleware/validate');
const { getSettings, publicSettings } = require('../services/settings');
const payments = require('../services/payments');
const { notifyAdmins } = require('../services/notify');
const mail = require('../services/mail');
const { availableSlots } = require('../services/bookings');

const formLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: () => env.isTest, message: { error: 'You have sent several enquiries. Try again in an hour.' },
});
const viewLimiter = rateLimit({ windowMs: 60 * 1000, limit: 90, skip: () => env.isTest, legacyHeaders: false });

const firstName = (name) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest.at(-1)[0]}.` : first;
};

router.get('/settings', async (_req, res) => res.json({ ...(await publicSettings()), emailEnabled: mail.enabled }));

// Only totals per category, for the home page. No titles or file addresses.
router.get('/portfolio/counts', async (_req, res) => {
  const cards = await projectCards();
  res.json(cards.reduce((totals, c) => ({ ...totals, [c.category]: (totals[c.category] || 0) + c.photos }), {}));
});

// All published media, used by the home page carousel.
router.get('/portfolio', async (_req, res) => {
  const items = await PortfolioItem.findAll({
    where: { published: true }, order: [['sortOrder', 'ASC'], ['id', 'DESC']], attributes: { exclude: ['publicId'] },
    include: [{ model: Project, as: 'Project', attributes: [], where: { published: true }, required: true }],
  });
  res.json(items);
});

router.get('/projects', async (_req, res) => res.json(await projectCards()));

const publishedProject = async (req, options) => {
  const row = await Project.findOne({ where: { id: parse(schemas.id, req.params.id), published: true }, ...options });
  if (!row) throw new HttpError(404, 'Project not found.');
  return row;
};

router.get('/projects/:id', async (req, res) => {
  const project = await publishedProject(req);
  const [media, ratings] = await Promise.all([
    PortfolioItem.findAll({ where: { ProjectId: project.id, published: true }, attributes: { exclude: ['publicId'] } }),
    ProjectRating.findAll({ where: { ProjectId: project.id }, attributes: ['rating', 'UserId'], raw: true }),
  ]);
  res.json({
    ...project.toJSON(), media: media.sort(mediaOrder),
    ratingCount: ratings.length, ratingAverage: average(ratings),
    myRating: ratings.find((r) => r.UserId === req.user?.id)?.rating || 0,
  });
});

router.get('/projects/:id/comments', async (req, res) => {
  const project = await publishedProject(req);
  const rows = await ProjectComment.findAll({
    where: { ProjectId: project.id, status: 'approved' }, order: [['createdAt', 'ASC']],
    include: [{ model: User, as: 'User', attributes: ['name', 'role'] }],
  });
  res.json(rows.map((c) => ({
    id: c.id, body: c.body, createdAt: c.createdAt, editedByStudio: c.editedByStudio, mine: c.UserId === req.user?.id,
    author: firstName(c.User.name), fromStudio: c.User.role === 'admin',
  })));
});

// Offers that are switched on and within their dates.
router.get('/promos', async (_req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.STUDIO_TIMEZONE || 'Africa/Lagos' }).format(new Date());
  const rows = await Promo.findAll({ where: { active: true }, order: [['createdAt', 'DESC']], attributes: { exclude: ['publicId'] } });
  res.json(rows.filter((r) => (!r.startsOn || r.startsOn <= today) && (!r.endsOn || r.endsOn >= today)));
});

router.get('/session-types', async (_req, res) => res.json(await SessionType.findAll({ where: { active: true }, order: [['price', 'ASC']] })));

router.get('/availability', async (req, res) => {
  const type = req.query.sessionTypeId ? await SessionType.findByPk(parse(schemas.id, req.query.sessionTypeId)) : null;
  res.json(await availableSlots(type));
});

router.get('/reviews', async (_req, res) => {
  const [rows, notes] = await Promise.all([
    Review.findAll({
      where: { status: 'approved' }, order: [['createdAt', 'DESC']],
      include: [{ model: User, as: 'User', attributes: ['name'] }, { model: Booking, as: 'Booking', attributes: ['sessionName'] }],
    }),
    Testimonial.findAll({ where: { published: true }, order: [['createdAt', 'DESC']] }),
  ]);
  const all = [
    ...rows.map((r) => ({
      id: `r${r.id}`, rating: r.rating, comment: r.comment, ownerReply: r.ownerReply, editedByStudio: r.editedByStudio,
      createdAt: r.createdAt, author: firstName(r.User.name), session: r.Booking.sessionName, source: '',
    })),
    ...notes.map((t) => ({
      id: `t${t.id}`, rating: t.rating, comment: t.comment, ownerReply: '', editedByStudio: false,
      createdAt: t.createdAt, author: firstName(t.name), session: t.session, source: t.source,
    })),
  ].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  res.json({
    count: all.length,
    average: all.length ? all.reduce((sum, r) => sum + r.rating, 0) / all.length : 0,
    distribution: [1, 2, 3, 4, 5].map((n) => all.filter((r) => r.rating === n).length),
    reviews: all,
  });
});

// Seasons repeat yearly: a season whose end has passed is moved to next year, so "Christmas" is on again every December.
const addYears = (day, n) => `${Number(day.slice(0, 4)) + n}${day.slice(4)}`;
function seasonNow(t, today) {
  if (!t.season) return { inSeason: false, seasonStart: null, seasonEnd: null };
  if (!t.seasonStart || !t.seasonEnd) return { inSeason: false, seasonStart: t.seasonStart, seasonEnd: t.seasonEnd };
  let [start, end] = [t.seasonStart, t.seasonEnd];
  for (let i = 0; i < 50 && end < today; i += 1) { start = addYears(start, 1); end = addYears(end, 1); }
  return { inSeason: start <= today && today <= end, seasonStart: start, seasonEnd: end };
}

// The price list: packages, extras and which are in season now.
router.get('/packages', async (_req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.STUDIO_TIMEZONE || 'Africa/Lagos' }).format(new Date());
  const [types, addOns, settings] = await Promise.all([
    SessionType.findAll({ where: { active: true }, order: [['sortOrder', 'ASC'], ['id', 'ASC']] }),
    AddOn.findAll({ where: { active: true }, order: [['sortOrder', 'ASC'], ['id', 'ASC']] }),
    getSettings(),
  ]);
  res.json({
    depositPercent: settings.depositPercent,
    payOnline: Boolean(env.paystackSecret),
    packages: types.map((t) => ({ ...t.toJSON(), ...seasonNow(t, today) })),
    addOns,
  });
});

// Paystack calls this when a payment succeeds. The signature proves it came from Paystack.
router.post('/payments/paystack/webhook', async (req, res) => {
  await payments.handleWebhook(req.rawBody, req.headers['x-paystack-signature']);
  res.status(200).end();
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
