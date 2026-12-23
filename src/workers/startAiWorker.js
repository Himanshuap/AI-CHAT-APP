const { Emitter } = require('@socket.io/redis-emitter');
const logger = require('../config/logger');
const { createWaitingConnection } = require('../config/redis');
const createProvider = require('../ai');
const createAiWorker = require('./aiWorker');

// Used by worker.js (its own process) and by server.js (RUN_WORKER_IN_PROCESS=true).
// Mongo and Redis must be connected first. Returns a function that stops the worker.
function startAiWorker() {
  const provider = createProvider(process.env);
  const connection = createWaitingConnection();
  // Publishes to the channels the Socket.io adapter listens on,
  // so the worker can emit to a room without having any sockets
  const emitter = new Emitter(connection);
  const worker = createAiWorker({ provider, emitter, connection });
  logger.info(`AI worker running with ${provider.constructor.name}`);

  return async function stopAiWorker() {
    await worker.close(); // takes no new jobs and waits for the running ones
    await connection.quit();
  };
}

module.exports = startAiWorker;
