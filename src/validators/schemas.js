const { z } = require('zod');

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

const createRoomSchema = z.object({
  name: z.string().trim().toLowerCase().min(2, 'Room name must be at least 2 characters').max(50),
});

module.exports = { signupSchema, loginSchema, messageSchema, createRoomSchema };

