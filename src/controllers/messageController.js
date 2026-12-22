const messageService = require('../services/messageService');
const roomService = require('../services/roomService');
const imageService = require('../services/imageService');

// Both use room._id, not req.params.id: the same id can be typed in upper or lower case,
// and that would give one room two cache keys
async function sendMessage(req, res) {
  const room = await roomService.assertMember(req.params.id, req.userId);
  const message = await messageService.sendMessage({ text: req.body.text, senderId: req.userId, roomId: room._id });
  res.status(201).json(message);
}

// requireMember has set req.room and uploadImage has set req.file
async function sendImage(req, res) {
  const roomId = req.room._id;
  const imageUrl = await imageService.saveImage({ buffer: req.file.buffer, mimeType: req.file.mimetype });
  const message = await messageService.sendMessage({ type: 'image', imageUrl, senderId: req.userId, roomId });

  req.app.get('io').to(`room:${roomId}`).emit('message:new', message);
  res.status(201).json(message);
}

async function getRoomMessages(req, res) {
  const room = await roomService.assertMember(req.params.id, req.userId);
  const { before, limit } = req.validQuery;
  const page = await messageService.getRoomMessages({ roomId: room._id, before, limit });
  res.json(page);
}

module.exports = { sendMessage, sendImage, getRoomMessages };
