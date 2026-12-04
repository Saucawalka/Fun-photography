const { User, Message } = require('../models');
const { HttpError } = require('../middleware/errors');
const { notifyUser, notifyAdmins } = require('./notify');
const realtime = require('./realtime');

// Used by both the socket event and the REST endpoint.
async function sendMessage(sender, { body, customerId }) {
  const fromAdmin = sender.role === 'admin';
  const targetId = fromAdmin ? customerId : sender.id; // customers can only write in their own thread
  const customer = fromAdmin ? await User.findOne({ where: { id: targetId || 0, role: 'customer' } }) : sender;
  if (!customer) throw new HttpError(404, 'Conversation not found.');
  const message = await Message.create({ body, fromAdmin, customerId: customer.id });
  const payload = message.toJSON();
  realtime.toAdmins('chat:message', payload);
  realtime.toUser(customer.id, 'chat:message', payload);
  const preview = body.slice(0, 120);
  if (fromAdmin) await notifyUser(customer.id, { type: 'message', title: 'New message from the studio', body: preview, link: '/chat' });
  else await notifyAdmins({ type: 'message', title: `New message from ${customer.name}`, body: preview, link: `/admin/chat?c=${customer.id}` });
  return payload;
}

async function markRead(reader, customerId) {
  const threadId = reader.role === 'admin' ? customerId : reader.id;
  if (!threadId) return;
  const [changed] = await Message.update(
    { readAt: new Date() },
    { where: { customerId: threadId, fromAdmin: reader.role !== 'admin', readAt: null } },
  );
  if (changed) {
    const payload = { customerId: threadId, byAdmin: reader.role === 'admin' };
    realtime.toAdmins('chat:read', payload);
    realtime.toUser(threadId, 'chat:read', payload);
  }
}

module.exports = { sendMessage, markRead };
