// Thin wrapper so HTTP routes can push events without knowing about the socket server.
let io = null;
module.exports = {
  attach: (server) => { io = server; },
  toUser: (id, event, payload) => io?.to(`user:${id}`).emit(event, payload),
  toAdmins: (event, payload) => io?.to('admins').emit(event, payload),
  disconnectUser: (id) => io?.in(`user:${id}`).disconnectSockets(true),
};
