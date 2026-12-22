const roomService = require('../services/roomService');
const presenceService = require('../services/presenceService');

async function createRoom(req, res) {
  const room = await roomService.createRoom({ name: req.body.name, userId: req.userId });
  res.status(201).json(room);
}

async function listAllRooms(req, res) {
  const rooms = await roomService.listAllRooms();
  res.json(rooms);
}

async function listMyRooms(req, res) {
  const rooms = await roomService.listMyRooms(req.userId);
  res.json(rooms);
}

async function joinRoom(req, res) {
  const room = await roomService.joinRoom({ roomId: req.params.id, userId: req.userId });
  res.json(room);
}

async function getOnlineUsers(req, res) {
  const room = await roomService.assertMember(req.params.id, req.userId);
  const users = await presenceService.getOnlineUsers(room.members);
  res.json(users);
}

module.exports = { createRoom, listAllRooms, listMyRooms, joinRoom, getOnlineUsers };