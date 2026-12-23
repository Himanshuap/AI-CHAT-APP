// The AI worker: a separate process from the chat servers. Start it with: npm run worker
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const logger = require('./config/logger');
const { redis } = require('./config/redis');
const onShutdown = require('./utils/shutdown');
const startAiWorker = require('./workers/startAiWorker');

async function start() {
  await connectDB();
  await redis.connect();

  const stopAiWorker = startAiWorker();

  onShutdown(async () => {
    await stopAiWorker();
    await redis.quit();
    await mongoose.disconnect();
  });
}

start().catch((err) => {
  logger.fatal({ err }, 'Could not start the worker');
  process.exit(1);
});
