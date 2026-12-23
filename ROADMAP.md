# ROADMAP — AI Chat App

✅ Phase 0 — REST backend: signup, login (JWT), auth middleware, messages, Zod, Jest tests, Docker
✅ Phase 1 — Live chat with Socket.io (socket auth at handshake, ack, broadcast)
✅ Phase 2 — Rooms: members-only messages, socket rooms, cursor pagination, test page, tests
✅ Phase 3 — Redis: Socket.io adapter, presence, typing, message cache, Nginx + 2 app servers, k6 load test
✅ Phase 4 — Rate limiting, image upload (local or S3 storage), message factory
✅ Phase 5 — AI assistant: @ai and slash commands, BullMQ worker, streamed replies, retries, mock or Claude provider
✅ Phase 5.5 — React frontend (Vite, in /client): login, rooms, live chat, typing, online users, images, streamed AI replies
✅ Phase 6a — Production-ready: pino logging, /health, graceful shutdown, helmet + CORS allowlist, README
✅ Phase 6b — Deployed on Render's free plan with MongoDB Atlas: https://chat-app-etcq.onrender.com

---

## ✅ Phase 2 — Rooms
- ✅ **Piece 2: members-only messages**
  - Message model: `room` field (ObjectId ref Room, required, `index: true`)
  - roomService.assertMember(roomId, userId): invalid id → 404, room missing → 404, not a member → 403 (compare with ObjectId `.equals()`, not `===`)
  - messageService: sendMessage({ text, senderId, roomId }) and getRoomMessages(roomId)
  - Routes: `GET /rooms/:id/messages` and `POST /rooms/:id/messages` (assertMember first)
  - Remove the old global `/messages` routes
- ✅ **Piece 3: socket rooms**
  - `room:join` { roomId } → assertMember → `socket.join('room:<id>')` → ack
  - `message:send` { roomId, text } → Zod → assertMember → save → `io.to('room:<id>').emit('message:new', ...)` → ack
- ✅ **Piece 4: cursor pagination**
  - `GET /rooms/:id/messages?before=<messageId>&limit=20` → `_id < before`, sort `_id` -1 → return `{ messages, nextCursor }`
- ✅ **Piece 5: test page + tests + CI**
  - public/index.html: create/join a room, pick a room, load history, "load older", live messages for that room only
  - Tests: non-member gets 403, member gets 200, pagination works
  - Fix GitHub Actions CI (.github/workflows/ci.yml) so `npm test` passes there

## ✅ Phase 3 — Scale with Redis
- Add a Redis service to docker-compose (REDIS_URL), use ioredis
- Socket.io Redis adapter so 2+ app servers share events (Pub/Sub)
- Presence: online users with Redis keys + TTL (heartbeat). Typing indicator with a short TTL
- Cache-aside: cache the latest page of a room's messages in Redis, invalidate on a new message
- Nginx in docker-compose load-balancing 2 app containers (sticky sessions for Socket.io).
  Proof: a user on app1 and a user on app2 receive each other's messages
- A small k6 load-test script; write the results in README

## ✅ Phase 4 — Protection + files
- Rate limiting with Redis, as our own small middleware (no library, so I can explain it):
  login 5/min per IP, messages 20 per 10s per user (REST and socket)
- Image upload in messages (multer). Storage interface (Strategy/Adapter):
  LocalStorage (default) and S3Storage (used only if AWS keys exist), chosen by env STORAGE_DRIVER
- Message types through a small Factory: text | image | ai

## ✅ Phase 5 — AI assistant
- A message starting with `@ai` in a room triggers an AI reply
- AI provider interface (Adapter): a real provider (API key from env) + a MockProvider used when no key is set,
  so tests and demos work without a key
- BullMQ queue on Redis: the socket handler adds a job; a separate worker process calls the AI
  and streams the reply into the room (`ai:token`, `ai:done`) through Redis
- Retries with backoff; a failed job posts an error message in the room
- Command pattern for slash commands: `/ai`, `/summarize` (last N messages), `/help`

## ✅ Phase 5.5 — React frontend (Vite, in /client)
- Login/signup, room list (mine + all, create/join), chat view with history + "load older"
- Live messages, typing indicator, online users, image upload, streaming AI reply
- Minimal clean styling. Uses the same backend

## ✅ Phase 6a — Production-ready
- Logging with pino (request id per request)
- /health checks Mongo + Redis. Graceful shutdown on SIGTERM. helmet + a CORS allowlist
- README: architecture diagram (mermaid), how to run, key design decisions, load-test numbers

## ✅ Phase 6b — Deploy
- Deploy on free tiers: Render (web service + Key Value) + MongoDB Atlas, with a Blueprint (render.yaml)
