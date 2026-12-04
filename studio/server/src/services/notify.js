const { User, Notification } = require('../models');
const realtime = require('./realtime');

async function notifyUser(userId, data) {
  const row = await Notification.create({ ...data, body: (data.body || '').slice(0, 300), UserId: userId });
  realtime.toUser(userId, 'notification', row.toJSON());
  return row;
}

async function notifyAdmins(data) {
  const admins = await User.findAll({ where: { role: 'admin', disabled: false }, attributes: ['id'] });
  await Promise.all(admins.map((a) => notifyUser(a.id, data)));
}

module.exports = { notifyUser, notifyAdmins };
