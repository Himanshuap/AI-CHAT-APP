const express = require('express');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQuery = require('../middleware/validateQuery');
const rateLimit = require('../middleware/rateLimit');
const requireMember = require('../middleware/requireMember');
const uploadImage = require('../middleware/uploadImage');
const { MESSAGE_LIMIT } = require('../services/rateLimitService');
const { createRoomSchema, messageSchema, messagesQuerySchema } = require('../validators/schemas');
const { createRoom, listAllRooms, listMyRooms, joinRoom, getOnlineUsers } = require('../controllers/roomController');
const { sendMessage, sendImage, getRoomMessages } = require('../controllers/messageController');

const router = express.Router();
const messageLimit = rateLimit(MESSAGE_LIMIT, (req) => req.userId);

router.use(auth);

router.post('/', validate(createRoomSchema), createRoom);
router.get('/', listAllRooms);
router.get('/mine', listMyRooms);
router.post('/:id/join', joinRoom);
router.get('/:id/online', getOnlineUsers);
router.get('/:id/messages', validateQuery(messagesQuerySchema), getRoomMessages);
router.post('/:id/messages', messageLimit, validate(messageSchema), sendMessage);
router.post('/:id/images', messageLimit, requireMember, uploadImage, sendImage);

module.exports = router;
