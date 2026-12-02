const { Server } = require('socket.io');
const env = require('../config/env');
const { userFromToken } = require('../middleware/auth');
const { parse, schemas } = require('../middleware/validate');
const { sendMessage, markRead } = require('../services/chat');
const realtime = require('../services/realtime');

function createSockets(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.clientUrls }, maxHttpBufferSize: 16 * 1024 });
  realtime.attach(io);

  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(socket.handshake.auth?.token);
      if (!user) return next(new Error('unauthorized'));
      socket.data = { userId: user.id, role: user.role, token: socket.handshake.auth.token, sent: [] };
      next();
    } catch {
      next(new Error('unavailable'));
    }
  });

  const studioOnline = async () => (await io.in('admins').fetchSockets()).length > 0;

  io.on('connection', async (socket) => {
    const { userId, role } = socket.data;
    socket.join(`user:${userId}`);
    if (role === 'admin') socket.join('admins');

    // Each event re-checks the token, so expiry and sign-out apply to open sockets too.
    const handle = (event, fn) => socket.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const user = await userFromToken(socket.data.token);
        if (!user) { reply({ error: 'Your session has ended. Sign in again.' }); return socket.disconnect(true); }
        reply({ ok: true, data: await fn(user, payload || {}) });
      } catch (err) {
        if (!err.status) console.error(err);
        reply({ error: err.status ? err.message : 'The message could not be sent.' });
      }
    });

    handle('chat:send', (user, payload) => {
      const now = Date.now();
      socket.data.sent = socket.data.sent.filter((t) => now - t < 10000);
      if (socket.data.sent.length >= 15) throw Object.assign(new Error('You are sending messages too quickly.'), { status: 429 });
      socket.data.sent.push(now);
      return sendMessage(user, parse(schemas.chat, payload));
    });

    handle('chat:read', (user, payload) => markRead(user, Number(payload.customerId) || undefined));

    socket.on('chat:typing', (payload) => {
      if (role === 'admin') {
        const target = Number(payload?.customerId);
        if (target) io.to(`user:${target}`).emit('chat:typing', { customerId: target });
      } else io.to('admins').emit('chat:typing', { customerId: userId });
    });

    handle('presence:get', async () => ({ online: await studioOnline() }));

    if (role === 'admin') io.emit('presence', { online: true });
    socket.on('disconnect', async () => {
      if (role === 'admin') io.emit('presence', { online: await studioOnline() });
    });
  });

  return io;
}

module.exports = createSockets;
