const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
  },
  { timestamps: true }
);

// One index for both the filter (room) and the sort (_id) when paging through history
messageSchema.index({ room: 1, _id: -1 });

module.exports = mongoose.model('Message', messageSchema);