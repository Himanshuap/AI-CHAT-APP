// Factory: the one place that knows which fields each message type has.
// To add a type, add one function here and its name to the enum in models/Message.js.
const builders = {
  text: ({ text, senderId }) => ({ text, sender: senderId }),
  image: ({ imageUrl, senderId }) => ({ imageUrl, sender: senderId }),
  ai: ({ text }) => ({ text }), // no sender: it is not written by a user (used in Phase 5)
};

function createMessageData({ type, roomId, ...fields }) {
  const build = builders[type];
  if (!build) throw new Error(`Unknown message type: ${type}`);
  return { type, room: roomId, ...build(fields) };
}

module.exports = createMessageData;
