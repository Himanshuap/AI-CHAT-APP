const Message = require('../models/Message');
const createMessageData = require('../factories/messageFactory');
const logger = require('../config/logger');
const { redis } = require('../config/redis');
const { DEFAULT_PAGE_SIZE } = require('../validators/schemas');

const CACHE_TTL = 60; // seconds
const cacheKey = (roomId) => `room:${roomId}:latest`;

// The cache is only a speed-up: if Redis fails, log it and carry on with Mongo
async function tryCache(command) {
  try {
    return await command();
  } catch (err) {
    logger.error({ err }, 'Cache error');
    return null;
  }
}

async function sendMessage({ type = 'text', text, imageUrl, senderId, roomId }) {
  const message = await Message.create(createMessageData({ type, text, imageUrl, senderId, roomId }));
  await tryCache(() => redis.del(cacheKey(roomId)));
  return message.populate('sender', 'name');
}

// Cache-aside: look in Redis, on a miss read Mongo and save the result in Redis.
// Only the latest page is cached: it is what everyone loads when they open a room.
async function getRoomMessages({ roomId, before, limit }) {
  const useCache = !before && limit === DEFAULT_PAGE_SIZE;

  if (useCache) {
    const cached = await tryCache(() => redis.get(cacheKey(roomId)));
    if (cached) return JSON.parse(cached);
  }

  const page = await findMessages({ roomId, before, limit });

  // The TTL limits stale data if a message is saved between our Mongo read and this write
  if (useCache) await tryCache(() => redis.set(cacheKey(roomId), JSON.stringify(page), 'EX', CACHE_TTL));
  return page;
}

async function findMessages({ roomId, before, limit }) {
  const filter = { room: roomId };
  if (before) filter._id = { $lt: before };

  // Fetch one extra message: if it exists, there is an older page
  const messages = await Message.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1)
    .populate('sender', 'name');

  const hasMore = messages.length > limit;
  if (hasMore) messages.pop();

  return { messages, nextCursor: hasMore ? messages[messages.length - 1]._id : null };
}

// The last user messages, oldest first (for /summarize). Skips images, AI replies and commands.
async function getLatestTexts(roomId, limit) {
  const messages = await Message.find({ room: roomId, type: 'text', text: { $not: /^(\/|@ai(\s|$))/i } })
    .sort({ _id: -1 })
    .limit(limit)
    .populate('sender', 'name');
  return messages.reverse();
}

module.exports = { sendMessage, getRoomMessages, getLatestTexts };
