const mongoose = require('mongoose');
const Room = require('../models/Room');

function httpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function createRoom({ name, userId }) {
  const existing = await Room.findOne({ name });
  if (existing) throw httpError('Room name already taken', 409);
  return Room.create({ name, createdBy: userId, members: [userId] });
}

async function listAllRooms() {
  return Room.find().select('name createdAt').sort({ name: 1 });
}

async function listMyRooms(userId) {
  return Room.find({ members: userId }).select('name members createdAt');
}

async function joinRoom({ roomId, userId }) {
  if (!mongoose.isValidObjectId(roomId)) throw httpError('Room not found', 404);
  const room = await Room.findByIdAndUpdate(
    roomId,
    { $addToSet: { members: userId } },
    { returnDocument: 'after' }
  );
  if (!room) throw httpError('Room not found', 404);
  return room;
}

async function assertMember(roomId, userId) {
  if (!mongoose.isValidObjectId(roomId)) throw httpError('Room not found', 404);

  const room = await Room.findById(roomId).select('members');
  if (!room) throw httpError('Room not found', 404);

  const isMember = room.members.some((memberId) => memberId.equals(userId));
  if (!isMember) throw httpError('You are not a member of this room', 403);

  return room;
}

module.exports = { createRoom, listAllRooms, listMyRooms, joinRoom, assertMember };