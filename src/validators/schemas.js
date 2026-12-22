const { z } = require('zod');

const DEFAULT_PAGE_SIZE = 20;
const MAX_STORED_TEXT = 10000; // AI replies can be longer than a user's 2000 characters

const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
  email: z.string().trim().toLowerCase().email('Invalid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email'),
  password: z.string().min(1, 'Password is required'),
});

const messageSchema = z.object({
  text: z.string().trim().min(1, 'Text is required').max(2000),
});

const roomIdSchema = z.object({
  roomId: z.string('Room id is required'),
});

const socketMessageSchema = messageSchema.extend({
  roomId: z.string('Room id is required'),
});

const messagesQuerySchema = z.object({
  before: z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid before cursor').optional(),
  limit: z.coerce.number('Limit must be a number').int().min(1).max(100).default(DEFAULT_PAGE_SIZE),
});

const createRoomSchema = z.object({
  name: z.string().trim().toLowerCase().min(2, 'Room name must be at least 2 characters').max(50),
});

module.exports = {
  DEFAULT_PAGE_SIZE,
  MAX_STORED_TEXT,
  signupSchema,
  loginSchema,
  messageSchema,
  roomIdSchema,
  socketMessageSchema,
  messagesQuerySchema,
  createRoomSchema,
};

