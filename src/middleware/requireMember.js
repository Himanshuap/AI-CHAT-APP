const roomService = require('../services/roomService');

// Used before an upload, so a non-member is rejected before we read their file
async function requireMember(req, res, next) {
  req.room = await roomService.assertMember(req.params.id, req.userId);
  next();
}

module.exports = requireMember;
