const http = require('http');
const env = require('./config/env');
const app = require('./app');
const createSockets = require('./sockets');
const { db } = require('./models');
const { addMissingColumns } = require('./config/migrate');
const { releaseExpiredHolds } = require('./services/bookings');

(async () => {
  await db.sync(); // creates missing tables
  await addMissingColumns(); // adds new columns to existing tables
  const server = http.createServer(app);
  createSockets(server);
  setInterval(() => releaseExpiredHolds().catch((e) => console.error('Hold sweep failed:', e.message)), 10 * 60000).unref();
  server.listen(env.port, () => console.log(`API listening on port ${env.port}`));
})().catch((err) => {
  console.error('Could not start:', err.message);
  process.exit(1);
});
