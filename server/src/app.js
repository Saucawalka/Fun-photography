const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const env = require('./config/env');
const { db } = require('./models');
const { loadUser } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errors');

const app = express();
app.set('trust proxy', env.trustProxy);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: env.clientUrls }));
app.use(compression());
// The raw body is kept so the payment webhook's signature can be checked.
app.use(express.json({ limit: '64kb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

app.get('/api/health', async (_req, res) => {
  await db.authenticate();
  res.json({ ok: true });
});
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, loadUser);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/public'));
app.use('/api', require('./routes/customer'));
app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use(errorHandler);

module.exports = app;
