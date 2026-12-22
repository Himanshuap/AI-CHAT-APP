// The AI worker: a separate process from the chat servers. Start it with: npm run worker
require('dotenv').config();
const { Emitter } = require('@socket.io/redis-emitter');
const connectDB = require('./config/db');
const { redis, createWaitingConnection } = require('./config/redis');
const createProvider = require('./ai');
const createAiWorker = require('./workers/aiWorker');

async function start() {
  await connectDB();
  await redis.connect();

  const provider = createProvider(process.env);
  const connection = createWaitingConnection();
  // Publishes to the channels the Socket.io adapter listens on,
  // so this process can emit to a room without having any sockets
  const emitter = new Emitter(connection);
  createAiWorker({ provider, emitter, connection });
  console.log(`AI worker running with ${provider.constructor.name}`);
}

start();
