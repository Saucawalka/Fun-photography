const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const { HttpError } = require('./errors');

const signToken = (user) => jwt.sign(
  { sub: String(user.id), v: user.tokenVersion },
  env.jwtSecret,
  { algorithm: 'HS256', expiresIn: user.role === 'admin' ? '8h' : '7d' },
);

// The user is re-read on every request, so disabling an account or changing a role applies at once.
async function userFromToken(token) {
  if (!token) return null;
  try {
    const { sub, v } = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    const user = await User.findByPk(Number(sub));
    return user && !user.disabled && user.tokenVersion === v ? user : null;
  } catch (err) {
    if (err.name?.includes('Token') || err.name === 'NotBeforeError') return null;
    throw err;
  }
}

async function loadUser(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  req.user = scheme === 'Bearer' ? await userFromToken(token) : null;
  next();
}

function requireAuth(req, _res, next) {
  next(req.user ? undefined : new HttpError(401, 'Sign in to continue.'));
}

function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Sign in to continue.'));
  next(req.user.role === 'admin' ? undefined : new HttpError(403, 'Only the studio owner can do this.'));
}

module.exports = { signToken, userFromToken, loadUser, requireAuth, requireAdmin };
