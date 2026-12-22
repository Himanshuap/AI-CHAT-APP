const socketAuth = require('./socketAuth');
const registerMessageHandlers = require('./messageHandler');
const presenceService = require('../services/presenceService');

function initSocket(io) {
  io.use(socketAuth);

  io.on('connection', (socket) => {
    console.log('socket connected:', socket.id, 'user:', socket.userId);

    const beat = () =>
      presenceService.markOnline(socket.userId).catch((err) => console.error('Heartbeat error:', err.message));
    beat();
    const heartbeat = setInterval(beat, presenceService.HEARTBEAT_MS);

    registerMessageHandlers(io, socket);

    // The online key is not deleted: the user may have another tab open. The TTL removes it.
    socket.on('disconnect', () => {
      clearInterval(heartbeat);
      console.log('socket disconnected:', socket.id);
    });
  });
}

module.exports = initSocket;