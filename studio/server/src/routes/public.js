// Settings, page-view counting and photo counts are open to everyone. The rest needs sign-in.
const crypto = require('crypto');
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const {
  PortfolioItem, Project, ProjectRating, ProjectComment, Promo, SessionType, Review, User, Booking, Enquiry, PageView,
} = require('../models');
const { projectCards, mediaOrder, average } = require('../services/projects');
const { HttpError } = require('../middleware/errors');
const { requireAuth } = require('../middleware/auth');
const { parse, schemas } = require('../middleware/validate');
const { getSettings } = require('../services/settings');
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

router.get('/settings', async (_req, res) => res.json({ ...(await getSettings()), emailEnabled: mail.enabled }));

// Only totals per category, for the home page. No titles or file addresses.
router.get('/portfolio/counts', async (_req, res) => {
  const cards = await projectCards();
  res.json(cards.reduce((totals, c) => ({ ...totals, [c.category]: (totals[c.category] || 0) + c.photos }), {}));
});

// All published media, used by the carousel on the signed-in home page.
router.get('/portfolio', requireAuth, async (_req, res) => {
  const items = await PortfolioItem.findAll({
    where: { published: true }, order: [['sortOrder', 'ASC'], ['id', 'DESC']], attributes: { exclude: ['publicId'] },
    include: [{ model: Project, as: 'Project', attributes: [], where: { published: true }, required: true }],
  });
  res.json(items);
});

router.get('/projects', requireAuth, async (_req, res) => res.json(await projectCards()));

const publishedProject = async (req, options) => {
  const row = await Project.findOne({ where: { id: parse(schemas.id, req.params.id), published: true }, ...options });
  if (!row) throw new HttpError(404, 'Project not found.');
  return row;
};

router.get('/projects/:id', requireAuth, async (req, res) => {
  const project = await publishedProject(req);
  const [media, ratings] = await Promise.all([
    PortfolioItem.findAll({ where: { ProjectId: project.id, published: true }, attributes: { exclude: ['publicId'] } }),
    ProjectRating.findAll({ where: { ProjectId: project.id }, attributes: ['rating', 'UserId'], raw: true }),
  ]);
  res.json({
    ...project.toJSON(), media: media.sort(mediaOrder),
    ratingCount: ratings.length, ratingAverage: average(ratings),
    myRating: ratings.find((r) => r.UserId === req.user.id)?.rating || 0,
  });
});

router.get('/projects/:id/comments', requireAuth, async (req, res) => {
  const project = await publishedProject(req);
  const rows = await ProjectComment.findAll({
    where: { ProjectId: project.id, status: 'approved' }, order: [['createdAt', 'ASC']],
    include: [{ model: User, as: 'User', attributes: ['name', 'role'] }],
  });
  res.json(rows.map((c) => ({
    id: c.id, body: c.body, createdAt: c.createdAt, editedByStudio: c.editedByStudio, mine: c.UserId === req.user.id,
    author: firstName(c.User.name), fromStudio: c.User.role === 'admin',
  })));
});

// Offers that are switched on and within their dates.
router.get('/promos', requireAuth, async (_req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.STUDIO_TIMEZONE || 'Africa/Lagos' }).format(new Date());
  const rows = await Promo.findAll({ where: { active: true }, order: [['createdAt', 'DESC']], attributes: { exclude: ['publicId'] } });
  res.json(rows.filter((r) => (!r.startsOn || r.startsOn <= today) && (!r.endsOn || r.endsOn >= today)));
});

router.get('/session-types', requireAuth, async (_req, res) => res.json(await SessionType.findAll({ where: { active: true }, order: [['price', 'ASC']] })));

router.get('/availability', requireAuth, async (req, res) => {
  const type = req.query.sessionTypeId ? await SessionType.findByPk(parse(schemas.id, req.query.sessionTypeId)) : null;
  res.json(await availableSlots(type));
});

router.get('/reviews', requireAuth, async (_req, res) => {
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

router.post('/enquiries', requireAuth, formLimiter, async (req, res) => {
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
