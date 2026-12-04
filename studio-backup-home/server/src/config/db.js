const { Sequelize } = require('sequelize');
const env = require('./env');

// The dialect comes from the URL: postgres://, mysql:// (install mysql2) or sqlite: (tests only).
const options = { logging: false };
// "no-verify" is for hosts such as Heroku Postgres that use certificates Node cannot verify.
if (env.databaseSsl !== 'false') options.dialectOptions = { ssl: { require: true, rejectUnauthorized: env.databaseSsl !== 'no-verify' } };

module.exports = new Sequelize(env.databaseUrl, options);
