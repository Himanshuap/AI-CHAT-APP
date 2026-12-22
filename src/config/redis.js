const Redis = require('ioredis');

// Tests use their own Redis database, because they delete every key in it
const url = process.env.NODE_ENV === 'test' ? process.env.REDIS_URL_TEST : process.env.REDIS_URL;
if (!url) throw new Error('REDIS_URL (or REDIS_URL_TEST for tests) is missing in .env');

const logError = (err) => console.error('Redis error:', err.message);

// lazyConnect: connect only when connect() is called (server.js, tests).
// The other two make commands fail fast when Redis is down instead of waiting for it,
// so a request can quickly fall back to Mongo.
const redis = new Redis(url, { lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 1 });
redis.on('error', logError);

// The Socket.io adapter needs two more connections: one that is subscribed can't run other commands.
// These do wait for Redis to come back (null = no retry limit), because the adapter doesn't catch errors.
function createPubSub() {
  const options = { enableOfflineQueue: true, maxRetriesPerRequest: null };
  const pub = redis.duplicate(options);
  const sub = redis.duplicate(options);
  pub.on('error', logError);
  sub.on('error', logError);
  return { pub, sub };
}

module.exports = { redis, createPubSub };
