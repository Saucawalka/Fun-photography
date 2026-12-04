const http = require('http');
const env = require('./config/env');
const app = require('./app');
const createSockets = require('./sockets');
const { db } = require('./models');
const upgrade = require('./services/upgrade');

(async () => {
  await db.sync(); // creates missing tables; see README before changing the schema
  const { wrapped, columns, priceList } = await upgrade();
  if (wrapped) console.log(`Upgrade: turned ${wrapped} existing portfolio item(s) into projects.`);
  if (columns) console.log(`Upgrade: added ${columns} new column(s).`);
  if (priceList) console.log(`Upgrade: loaded ${priceList} price list entries (packages and extras).`);
  const server = http.createServer(app);
  createSockets(server);
  server.listen(env.port, () => console.log(`API listening on port ${env.port}`));
})().catch((err) => {
  console.error('Could not start:', err.message);
  process.exit(1);
});
