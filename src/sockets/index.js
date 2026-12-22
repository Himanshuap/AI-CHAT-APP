const socketAuth = require('./socketAuth');
const registerMessageHandlers = require('./messageHandler');
const logger = require('../config/logger');
const presenceService = require('../services/presenceService');

function initSocket(io) {
  io.use(socketAuth);

  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id, userId: socket.userId }, 'Socket connected');

    const beat = () =>
      presenceService.markOnline(socket.userId).catch((err) => logger.error({ err }, 'Heartbeat error'));
    beat();
    const heartbeat = setInterval(beat, presenceService.HEARTBEAT_MS);

    registerMessageHandlers(io, socket);

    // The online key is not deleted: the user may have another tab open. The TTL removes it.
    socket.on('disconnect', () => {
      clearInterval(heartbeat);
      logger.info({ socketId: socket.id }, 'Socket disconnected');
    });
  });
}

module.exports = initSocket;