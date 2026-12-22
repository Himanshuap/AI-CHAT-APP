// The AI worker: a separate process from the chat servers. Start it with: npm run worker
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { Emitter } = require('@socket.io/redis-emitter');
const connectDB = require('./config/db');
const logger = require('./config/logger');
const { redis, createWaitingConnection } = require('./config/redis');
const createProvider = require('./ai');
const onShutdown = require('./utils/shutdown');
const createAiWorker = require('./workers/aiWorker');

async function start() {
  await connectDB();
  await redis.connect();

  const provider = createProvider(process.env);
  const connection = createWaitingConnection();
  // Publishes to the channels the Socket.io adapter listens on,
  // so this process can emit to a room without having any sockets
  const emitter = new Emitter(connection);
  const worker = createAiWorker({ provider, emitter, connection });
  logger.info(`AI worker running with ${provider.constructor.name}`);

  onShutdown(async () => {
    await worker.close(); // takes no new jobs and waits for the running ones
    await Promise.all([connection.quit(), redis.quit()]);
    await mongoose.disconnect();
  });
}

start().catch((err) => {
  logger.fatal({ err }, 'Could not start the worker');
  process.exit(1);
});
