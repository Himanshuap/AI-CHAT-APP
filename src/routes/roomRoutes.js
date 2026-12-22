const express = require('express');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createRoomSchema } = require('../validators/schemas');
const { createRoom, listAllRooms, listMyRooms, joinRoom } = require('../controllers/roomController');

const router = express.Router();

router.use(auth);

router.post('/', validate(createRoomSchema), createRoom);
router.get('/', listAllRooms);
router.get('/mine', listMyRooms);
router.post('/:id/join', joinRoom);

module.exports = router;