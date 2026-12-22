const Redis = require('ioredis');
const logger = require('./logger');

// Tests use their own Redis database, because they delete every key in it
const url = process.env.NODE_ENV === 'test' ? process.env.REDIS_URL_TEST : process.env.REDIS_URL;
if (!url) throw new Error('REDIS_URL (or REDIS_URL_TEST for tests) is missing in .env');

const logError = (err) => logger.error({ err }, 'Redis error');

// lazyConnect: connect only when connect() is called (server.js, tests).
// The other two make commands fail fast when Redis is down instead of waiting for it,
// so a request can quickly fall back to Mongo.
const redis = new Redis(url, { lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 1 });
redis.on('error', logError);

// A connection that waits for Redis to come back (null = no retry limit).
// The Socket.io adapter and emitter need it because they don't catch errors; a BullMQ worker requires it.
function createWaitingConnection() {
  const connection = redis.duplicate({ enableOfflineQueue: true, maxRetriesPerRequest: null });
  connection.on('error', logError);
  return connection;
}

// The Socket.io adapter needs two more connections: one that is subscribed can't run other commands
function createPubSub() {
  return { pub: createWaitingConnection(), sub: createWaitingConnection() };
}

module.exports = { redis, createWaitingConnection, createPubSub };
