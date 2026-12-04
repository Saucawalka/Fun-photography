const crypto = require('crypto');
const bcrypt = require('bcrypt');
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { User } = require('../models');
const { signToken, requireAuth } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { parse, schemas } = require('../middleware/validate');
const mail = require('../services/mail');
const realtime = require('../services/realtime');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: () => env.isTest, message: { error: 'Too many attempts. Wait 15 minutes and try again.' },
});

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role });
const session = (u) => ({ token: signToken(u), user: publicUser(u) });
// Compared against when no account matches, so response time does not reveal which emails exist.
const dummyHash = bcrypt.hashSync('placeholder-password', env.bcryptRounds);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function checkLogin(body, adminOnly) {
  const { email, password } = parse(schemas.login, body);
  const user = await User.findOne({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash || dummyHash);
  if (!ok || !user || user.disabled || (adminOnly && user.role !== 'admin')) throw new HttpError(401, 'Email or password is incorrect.');
  return user;
}

router.post('/register', limiter, async (req, res) => {
  const { name, email, password } = parse(schemas.register, req.body);
  if (await User.findOne({ where: { email } })) throw new HttpError(409, 'An account with this email already exists. Sign in instead.');
  // The role is never read from the request.
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, env.bcryptRounds) });
  res.status(201).json(session(user));
});

router.post('/login', limiter, async (req, res) => res.json(session(await checkLogin(req.body, false))));
router.post('/admin/login', limiter, async (req, res) => res.json(session(await checkLogin(req.body, true))));
router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/me', requireAuth, async (req, res) => {
  await req.user.update(parse(schemas.profile, req.body));
  res.json({ user: publicUser(req.user) });
});

router.post('/password', requireAuth, limiter, async (req, res) => {
  const { currentPassword, newPassword } = parse(schemas.changePassword, req.body);
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) throw new HttpError(400, 'Your current password is incorrect.');
  await req.user.update({ passwordHash: await bcrypt.hash(newPassword, env.bcryptRounds), tokenVersion: req.user.tokenVersion + 1 });
  realtime.disconnectUser(req.user.id);
  res.json(session(req.user));
});

router.post('/logout', requireAuth, async (req, res) => {
  await req.user.increment('tokenVersion');
  realtime.disconnectUser(req.user.id);
  res.status(204).end();
});

router.post('/forgot', limiter, async (req, res) => {
  const { email } = parse(schemas.forgot, req.body);
  if (!mail.enabled) throw new HttpError(503, 'Password reset email is not set up yet. Contact the studio for help.');
  const user = await User.findOne({ where: { email, disabled: false } });
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    await user.update({ resetTokenHash: sha(token), resetExpiresAt: new Date(Date.now() + 30 * 60 * 1000) });
    // Not awaited: the response takes the same time whether or not the account exists.
    mail.sendMail({
      to: user.email, subject: 'Reset your password',
      text: `Use this link within 30 minutes to choose a new password:\n${env.clientUrls[0]}/reset-password#${token}\n\nIf you did not ask for this, ignore this email.`,
    });
  }
  res.json({ message: 'If that email has an account, a reset link is on its way.' });
});

router.post('/reset', limiter, async (req, res) => {
  const { token, password } = parse(schemas.reset, req.body);
  const user = await User.findOne({ where: { resetTokenHash: sha(token) } });
  if (!user || user.disabled || !user.resetExpiresAt || user.resetExpiresAt < new Date()) throw new HttpError(400, 'This reset link is invalid or has expired.');
  await user.update({
    passwordHash: await bcrypt.hash(password, env.bcryptRounds), tokenVersion: user.tokenVersion + 1,
    resetTokenHash: null, resetExpiresAt: null,
  });
  realtime.disconnectUser(user.id);
  res.json({ message: 'Password changed. You can sign in now.' });
});

module.exports = router;
