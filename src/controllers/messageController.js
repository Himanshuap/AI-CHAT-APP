const messageService = require('../services/messageService');
const roomService = require('../services/roomService');

// Both use room._id, not req.params.id: the same id can be typed in upper or lower case,
// and that would give one room two cache keys
async function sendMessage(req, res) {
  const room = await roomService.assertMember(req.params.id, req.userId);
  const message = await messageService.sendMessage({ text: req.body.text, senderId: req.userId, roomId: room._id });
  res.status(201).json(message);
}

async function getRoomMessages(req, res) {
  const room = await roomService.assertMember(req.params.id, req.userId);
  const { before, limit } = req.validQuery;
  const page = await messageService.getRoomMessages({ roomId: room._id, before, limit });
  res.json(page);
}

module.exports = { sendMessage, getRoomMessages };
