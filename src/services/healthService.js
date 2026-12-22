const { setTimeout: wait } = require('timers/promises');
const mongoose = require('mongoose');
const { redis } = require('../config/redis');
const logger = require('../config/logger');

const TIMEOUT_MS = 2000; // the Mongo driver would wait 30s before it gives up

async function isUp(name, ping) {
  // ref: false = this timer doesn't keep the process alive
  const timeout = wait(TIMEOUT_MS, null, { ref: false }).then(() => {
    throw new Error('Timed out');
  });

  try {
    await Promise.race([ping(), timeout]);
    return true;
  } catch (err) {
    logger.warn({ err }, `Health check: ${name} is down`);
    return false;
  }
}

// Mongo down = error: nothing works. Redis down = degraded: the REST API still works without it.
async function checkHealth() {
  const [mongoUp, redisUp] = await Promise.all([
    isUp('Mongo', () => mongoose.connection.db.admin().ping()),
    isUp('Redis', () => redis.ping()),
  ]);

  let status = 'ok';
  if (!redisUp) status = 'degraded';
  if (!mongoUp) status = 'error';
  return { status, mongo: mongoUp ? 'up' : 'down', redis: redisUp ? 'up' : 'down' };
}

module.exports = { checkHealth };
