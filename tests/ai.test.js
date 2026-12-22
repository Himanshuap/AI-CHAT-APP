require('dotenv').config({ quiet: true });
const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const { Emitter } = require('@socket.io/redis-emitter');
const { io: connect } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../src/app');
const initSocket = require('../src/sockets');
const { redis, createPubSub, createWaitingConnection } = require('../src/config/redis');
const Message = require('../src/models/Message');
const Room = require('../src/models/Room');
const User = require('../src/models/User');
const createProvider = require('../src/ai');
const ClaudeProvider = require('../src/ai/ClaudeProvider');
const MockProvider = require('../src/ai/MockProvider');
const parseCommand = require('../src/commands');
const createAiWorker = require('../src/workers/aiWorker');

jest.setTimeout(30000);

const ERROR_TEXT = 'Sorry, I could not answer. Please try again later.';

let servers = [];
let connection;
let worker;
let clients = [];

async function startServer() {
  const server = http.createServer(app);
  const io = new Server(server);
  const { pub, sub } = createPubSub();
  io.adapter(createAdapter(pub, sub));
  initSocket(io);
  await new Promise((resolve) => server.listen(0, resolve));

  const stop = async () => {
    await io.close();
    await Promise.all([pub.quit(), sub.quit()]);
  };
  return { url: `http://localhost:${server.address().port}`, stop };
}

beforeAll(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {}); // failed jobs are logged on purpose
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
  await redis.connect();
  connection = createWaitingConnection();
  servers = [await startServer(), await startServer()];
});

afterEach(async () => {
  clients.forEach((client) => client.disconnect());
  clients = [];
  await worker?.close(); // waits for running jobs, so they can't write after the cleanup
  worker = null;
  await Promise.all([User, Room, Message].map((model) => model.deleteMany({})));
  await redis.flushdb();
});

afterAll(async () => {
  await Promise.all(servers.map((server) => server.stop()));
  await connection.quit();
  await mongoose.disconnect();
  await redis.quit();
});

// Tests never use the real AI, even if .env has a key
function startWorker(provider) {
  worker = createAiWorker({ provider, emitter: new Emitter(connection), connection });
}

async function createUser(name, server = servers[0]) {
  const user = await User.create({ name, email: `${name}@gmail.com`, password: 'not-used' });
  const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET);
  const socket = connect(server.url, { auth: { token } });
  clients.push(socket);
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });
  return { id: user._id, socket };
}

const emit = (user, event, data) => user.socket.timeout(3000).emitWithAck(event, data);

// Creates a room with these members and joins all their sockets
async function createRoom(...users) {
  const room = await Room.create({ name: 'general', createdBy: users[0].id, members: users.map((user) => user.id) });
  const roomId = room.id;
  for (const user of users) expect(await emit(user, 'room:join', { roomId })).toEqual({ ok: true });
  return roomId;
}

// Records tokens, and resolves with them when the reply is done
function nextReply(user) {
  const tokens = [];
  user.socket.on('ai:token', (token) => tokens.push(token));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no ai:done event')), 10000);
    user.socket.once('ai:done', (done) => {
      clearTimeout(timer);
      resolve({ tokens, done });
    });
  });
}

describe('AI providers', () => {
  test('uses the mock without a key and Claude with one', () => {
    expect(createProvider({})).toBeInstanceOf(MockProvider);
    expect(createProvider({ ANTHROPIC_API_KEY: '' })).toBeInstanceOf(MockProvider);
    expect(createProvider({ ANTHROPIC_API_KEY: 'fake' })).toBeInstanceOf(ClaudeProvider);
    expect(createProvider({ ANTHROPIC_API_KEY: 'fake', AI_MODEL: 'my-model' }).model).toBe('my-model');
  });

  // A fake Anthropic client that streams these pieces of text
  function fakeClient(texts, stopReason) {
    return {
      messages: {
        stream: () => ({
          async *[Symbol.asyncIterator]() {
            yield { type: 'message_start' };
            for (const text of texts) yield { type: 'content_block_delta', delta: { type: 'text_delta', text } };
          },
          finalMessage: async () => ({ stop_reason: stopReason }),
        }),
      },
    };
  }

  test('Claude passes on each piece of text and returns the full reply', async () => {
    const provider = new ClaudeProvider({ client: fakeClient(['Hel', 'lo'], 'end_turn') });
    const tokens = [];
    const reply = await provider.streamReply({ prompt: 'hi', onToken: (text) => tokens.push(text) });
    expect(tokens).toEqual(['Hel', 'lo']);
    expect(reply).toBe('Hello');
  });

  test('a Claude refusal becomes a polite reply', async () => {
    const provider = new ClaudeProvider({ client: fakeClient(['Hel'], 'refusal') });
    expect(await provider.streamReply({ prompt: 'hi', onToken: () => {} })).toMatch(/can't help/);
  });
});

describe('Commands', () => {
  test('parseCommand finds the command and its text', () => {
    expect(parseCommand('hello @ai')).toBeNull();
    expect(parseCommand('@aidan hello')).toBeNull();
    expect(parseCommand('@ai  what is Redis?')).toMatchObject({ command: { name: '/ai' }, args: 'what is Redis?' });
    expect(parseCommand('/AI hi')).toMatchObject({ command: { name: '/ai' }, args: 'hi' });
    expect(() => parseCommand('/abc')).toThrow('Unknown command /abc. Try /help');
  });

  test('/help answers only the sender and saves nothing', async () => {
    const asha = await createUser('asha');
    const roomId = await createRoom(asha);
    const res = await emit(asha, 'message:send', { roomId, text: '/help' });
    expect(res.ok).toBe(true);
    expect(res.notice).toMatch(/\/ai[^]*\/summarize[^]*\/help/);
    expect(await Message.countDocuments()).toBe(0);
  });

  test('bad commands and non-members get an error and save nothing', async () => {
    const asha = await createUser('asha');
    const ben = await createUser('ben');
    const roomId = await createRoom(asha);
    expect((await emit(asha, 'message:send', { roomId, text: '/abc' })).error).toMatch(/Unknown command/);
    expect((await emit(asha, 'message:send', { roomId, text: '@ai' })).error).toMatch(/Write a question/);
    expect((await emit(ben, 'message:send', { roomId, text: '@ai hi' })).error).toMatch(/not a member/);
    expect(await Message.countDocuments()).toBe(0);
    expect(await redis.keys('bull:*')).toEqual([]); // no job was added
  });

  test('the 6th AI request in a minute is refused', async () => {
    const asha = await createUser('asha');
    const roomId = await createRoom(asha);
    for (let i = 0; i < 5; i++) {
      expect(await emit(asha, 'message:send', { roomId, text: '@ai hi' })).toEqual({ ok: true });
    }
    expect((await emit(asha, 'message:send', { roomId, text: '/summarize' })).error).toMatch(/Too many requests/);
    expect(await emit(asha, 'message:send', { roomId, text: 'normal message' })).toEqual({ ok: true });
  });
});

describe('AI replies', () => {
  test('are streamed to users on both servers and saved', async () => {
    startWorker(new MockProvider({ delayMs: 1 }));
    const asha = await createUser('asha', servers[0]);
    const ben = await createUser('ben', servers[1]);
    const roomId = await createRoom(asha, ben);

    const replies = [nextReply(asha), nextReply(ben)];
    expect(await emit(asha, 'message:send', { roomId, text: '@ai what is Redis?' })).toEqual({ ok: true });

    for (const { tokens, done } of await Promise.all(replies)) {
      expect(tokens.length).toBeGreaterThan(1);
      expect(tokens.map((token) => token.text).join('')).toBe(done.message.text);
      expect(done).toMatchObject({ roomId, replyId: tokens[0].replyId, message: { type: 'ai', room: roomId } });
      expect(done.message.text).toContain('what is Redis?');
    }
    const saved = await Message.find().sort({ createdAt: 1 });
    expect(saved.map((message) => message.type)).toEqual(['text', 'ai']);
  });

  test('/summarize sends the chat, oldest first, without commands', async () => {
    const provider = { streamReply: jest.fn().mockResolvedValue('a summary') };
    startWorker(provider);
    const asha = await createUser('asha');
    const roomId = await createRoom(asha);
    for (const text of ['one', '/ai two', '@ai three', 'four']) {
      await Message.create({ text, sender: asha.id, room: roomId });
    }

    const reply = nextReply(asha);
    await emit(asha, 'message:send', { roomId, text: '/summarize' });
    expect((await reply).done.message.text).toBe('a summary');
    expect(provider.streamReply.mock.calls[0][0].prompt).toBe('asha: one\nasha: four');
  });

  test('a temporary error is retried', async () => {
    let calls = 0;
    startWorker({
      async streamReply({ onToken }) {
        calls++;
        onToken(`try ${calls}`);
        if (calls === 1) throw Object.assign(new Error('busy'), { status: 429 });
        return 'worked';
      },
    });
    const asha = await createUser('asha');
    const roomId = await createRoom(asha);

    const reply = nextReply(asha);
    await emit(asha, 'message:send', { roomId, text: '@ai hi' });
    const { tokens, done } = await reply;
    expect(tokens.map(({ attempt, text }) => [attempt, text])).toEqual([[1, 'try 1'], [2, 'try 2']]);
    expect(done.message.text).toBe('worked');
    expect(await Message.countDocuments({ type: 'ai' })).toBe(1);
  });

  test.each([
    ['after 3 tries for a temporary error', undefined, 3],
    ['at once for a bad API key', 401, 1],
  ])('an error message is posted %s', async (name, status, expectedCalls) => {
    const provider = { streamReply: jest.fn().mockRejectedValue(Object.assign(new Error('failed'), { status })) };
    startWorker(provider);
    const asha = await createUser('asha');
    const roomId = await createRoom(asha);

    const reply = nextReply(asha);
    await emit(asha, 'message:send', { roomId, text: '@ai hi' });
    expect((await reply).done.message.text).toBe(ERROR_TEXT);
    expect(provider.streamReply).toHaveBeenCalledTimes(expectedCalls);
    expect(await Message.countDocuments({ type: 'ai' })).toBe(1);
  });
});
