const Message = require('../models/Message');

async function sendMessage({ text, senderId, roomId }) {
  const message = await Message.create({ text, sender: senderId, room: roomId });
  return message.populate('sender', 'name');
}

async function getRoomMessages({ roomId, before, limit }) {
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

module.exports = { sendMessage, getRoomMessages };
