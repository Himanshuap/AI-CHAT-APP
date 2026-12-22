const logger = require('../config/logger');
const { redis } = require('../config/redis');
const httpError = require('../utils/httpError');

const LOGIN_LIMIT = { name: 'login', max: 5, windowSeconds: 60 };
const MESSAGE_LIMIT = { name: 'message', max: 20, windowSeconds: 10 };
const AI_LIMIT = { name: 'ai', max: 5, windowSeconds: 60 }; // each AI call costs money

// Fixed window: count requests in one Redis key that expires when the window ends.
// id is who we are counting: an IP or a user id.
async function checkLimit({ name, max, windowSeconds }, id) {
  const key = `ratelimit:${name}:${id}`;
  let count;
  let secondsLeft;

  try {
    // MULTI runs all three together, so the counter can never exist without an expiry.
    // NX = only the first request of a window creates the key, so later ones don't extend it.
    const results = await redis.multi().set(key, 0, 'EX', windowSeconds, 'NX').incr(key).ttl(key).exec();
    count = results[1][1]; // each result is [error, value]
    secondsLeft = results[2][1];
  } catch (err) {
    // If Redis is down, let people in: a working chat matters more than the limit
    logger.error({ err }, 'Rate limit error');
    return;
  }

  if (count > max) throw httpError(`Too many requests, try again in ${Math.max(secondsLeft, 1)}s`, 429);
}

module.exports = { checkLimit, LOGIN_LIMIT, MESSAGE_LIMIT, AI_LIMIT };
