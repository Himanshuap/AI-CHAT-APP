const logger = require('../config/logger');
const messageService = require('../services/messageService');
const roomService = require('../services/roomService');
const authService = require('../services/authService');
const presenceService = require('../services/presenceService');
const { checkLimit, MESSAGE_LIMIT } = require('../services/rateLimitService');
const parseCommand = require('../commands');
const { roomIdSchema, socketMessageSchema } = require('../validators/schemas');

// Wraps a socket event: validate the data, run the logic, send the result (or the error) in the ack.
// logic can return extra fields for the ack, e.g. { notice } from /help.
function handle(schema, logic) {
  return async (data, ack) => {
    // A client can send anything as ack; calling a non-function would crash the server
    const reply = typeof ack === 'function' ? ack : () => {};

    const result = schema.safeParse(data);
    if (!result.success) return reply({ error: result.error.issues[0].message });

    try {
      const extra = await logic(result.data);
      reply({ ok: true, ...extra });
    } catch (err) {
      if (!err.status) logger.error({ err, userId: socket.userId }, 'Socket event failed');
      reply({ error: err.status ? err.message : 'Something went wrong' });
    }
  };
}

function registerMessageHandlers(io, socket) {
  socket.on('room:join', handle(roomIdSchema, async ({ roomId }) => {
    const room = await roomService.assertMember(roomId, socket.userId);
    socket.join(`room:${room._id}`);
  }));

  socket.on('message:send', handle(socketMessageSchema, async ({ roomId, text }) => {
    // Same counter as the REST routes, so using both doesn't double the limit
    await checkLimit(MESSAGE_LIMIT, socket.userId);
    // Checked again here: a client can send without ever calling room:join
    const room = await roomService.assertMember(roomId, socket.userId);

    const postMessage = async () => {
      const message = await messageService.sendMessage({ text, senderId: socket.userId, roomId: room._id });
      io.to(`room:${room._id}`).emit('message:new', message);
    };

    const parsed = parseCommand(text);
    if (!parsed) return postMessage();
    return parsed.command.execute({ args: parsed.args, userId: socket.userId, roomId: room._id, postMessage });
  }));

  socket.on('typing', handle(roomIdSchema, async ({ roomId }) => {
    const room = await roomService.assertMember(roomId, socket.userId);
    const isNew = await presenceService.startTyping(room._id, socket.userId);
    if (!isNew) return;

    const user = await authService.getMe(socket.userId);
    // socket.to = everyone in the room except the person typing
    socket.to(`room:${room._id}`).emit('typing', { roomId: room._id, userId: user._id, name: user.name });
  }));
}

module.exports = registerMessageHandlers;
