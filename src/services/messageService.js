const Message = require('../models/Message');

async function sendMessage({ text, senderId, roomId }) {
  const message = await Message.create({ text, sender: senderId, room: roomId });
  return message.populate('sender', 'name');
}

async function getRoomMessages(roomId) {
  return Message.find({ room: roomId })
    .sort({ createdAt: -1 })
    .limit(20)
    .populate('sender', 'name');
}

module.exports = { sendMessage, getRoomMessages };