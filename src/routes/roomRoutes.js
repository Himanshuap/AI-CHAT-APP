const express = require('express');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQuery = require('../middleware/validateQuery');
const { createRoomSchema, messageSchema, messagesQuerySchema } = require('../validators/schemas');
const { createRoom, listAllRooms, listMyRooms, joinRoom, getOnlineUsers } = require('../controllers/roomController');
const { sendMessage, getRoomMessages } = require('../controllers/messageController');

const router = express.Router();

router.use(auth);

router.post('/', validate(createRoomSchema), createRoom);
router.get('/', listAllRooms);
router.get('/mine', listMyRooms);
router.post('/:id/join', joinRoom);
router.get('/:id/online', getOnlineUsers);
router.get('/:id/messages', validateQuery(messagesQuerySchema), getRoomMessages);
router.post('/:id/messages', validate(messageSchema), sendMessage);

module.exports = router;
