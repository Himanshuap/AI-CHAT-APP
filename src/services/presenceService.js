const logger = require('../config/logger');
const { redis } = require('../config/redis');
const User = require('../models/User');

const ONLINE_TTL = 30; // seconds
const HEARTBEAT_MS = 10000; // well below the TTL, so one missed beat doesn't show the user as offline
const TYPING_TTL = 3; // seconds

async function markOnline(userId) {
  await redis.set(`online:${userId}`, 1, 'EX', ONLINE_TTL);
}

async function getOnlineUsers(userIds) {
  let values;
  try {
    values = await redis.mget(userIds.map((id) => `online:${id}`));
  } catch (err) {
    // The online list is only a nice-to-have: if Redis is down, show nobody instead of an error
    logger.error({ err }, 'Presence error');
    return [];
  }

  const onlineIds = userIds.filter((id, i) => values[i] !== null);
  return User.find({ _id: { $in: onlineIds } }).select('name');
}

// NX = set only if the key doesn't exist. Returns true only once per TTL,
// so fast typing doesn't send an event on every key press.
async function startTyping(roomId, userId) {
  const result = await redis.set(`typing:${roomId}:${userId}`, 1, 'EX', TYPING_TTL, 'NX');
  return result === 'OK';
}

module.exports = { markOnline, getOnlineUsers, startTyping, HEARTBEAT_MS };
