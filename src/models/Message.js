const mongoose = require('mongoose');
const { MAX_STORED_TEXT } = require('../validators/schemas');

const messageSchema = new mongoose.Schema(
  {
    // Messages saved before this field existed are read as 'text' because of the default
    type: { type: String, enum: ['text', 'image', 'ai'], default: 'text' },
    text: { type: String, required: function () { return this.type !== 'image'; }, trim: true, maxlength: MAX_STORED_TEXT },
    imageUrl: { type: String, required: function () { return this.type === 'image'; } },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: function () { return this.type !== 'ai'; },
    },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
  },
  { timestamps: true }
);

// One index for both the filter (room) and the sort (_id) when paging through history
messageSchema.index({ room: 1, _id: -1 });

module.exports = mongoose.model('Message', messageSchema);