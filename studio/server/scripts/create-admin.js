// Creates the owner account, or resets its password. Reads ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME.
const bcrypt = require('bcrypt');
const env = require('../src/config/env');
const { db, User } = require('../src/models');
const { parse, schemas } = require('../src/middleware/validate');

(async () => {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Studio Owner' } = process.env;
  const data = parse(schemas.register, { name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  await db.sync();
  const passwordHash = await bcrypt.hash(data.password, env.bcryptRounds);
  const existing = await User.findOne({ where: { email: data.email } });
  if (existing && existing.role !== 'admin') throw new Error('That email belongs to a customer account. Use a different email.');
  if (existing) await existing.update({ passwordHash, disabled: false, tokenVersion: existing.tokenVersion + 1 });
  else await User.create({ name: data.name, email: data.email, passwordHash, role: 'admin' });
  console.log(`Owner account ready: ${data.email}`);
  await db.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
