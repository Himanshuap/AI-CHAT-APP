const messageService = require('../services/messageService');
const roomService = require('../services/roomService');

async function sendMessage(req, res) {
  const roomId = req.params.id;
  await roomService.assertMember(roomId, req.userId);
  const message = await messageService.sendMessage({ text: req.body.text, senderId: req.userId, roomId });
  res.status(201).json(message);
}

async function getRoomMessages(req, res) {
  const roomId = req.params.id;
  await roomService.assertMember(roomId, req.userId);
  const messages = await messageService.getRoomMessages(roomId);
  res.json(messages);
}

module.exports = { sendMessage, getRoomMessages };
