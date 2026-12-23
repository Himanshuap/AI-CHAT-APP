# AI Chat App

**Live demo:** https://chat-app-etcq.onrender.com

> The demo runs on Render's free plan:
> - It sleeps after 15 minutes without traffic, so the first load can take about a minute.
> - Uploaded images are lost when it restarts.
> - It is a single instance. The 2 servers + Nginx described below run with Docker Compose.

A group chat with live messages, images and an AI assistant. It runs on several servers at once,
and users on different servers still see each other's messages.

**Stack:** Node 22, Express 5, MongoDB, Redis, Socket.io, BullMQ, React, Nginx, Docker Compose

**Features**
- Signup and login with JWT; rooms where only members can read and write
- Live messages, typing indicator, online users, image upload
- AI assistant with streamed replies: `@ai <question>`, `/ai`, `/summarize`, `/help`
- Rate limits, request logs, health check, graceful shutdown

## Architecture

```mermaid
flowchart TD
    Browser["Browser (React)"] -->|"HTTP + WebSocket"| Nginx["Nginx load balancer"]
    Nginx --> App1["app1: Express + Socket.io"]
    Nginx --> App2["app2: Express + Socket.io"]

    App1 & App2 -->|"users, rooms, messages"| Mongo[("MongoDB")]
    App1 & App2 <-->|"socket events, cache, presence, rate limits, AI jobs"| Redis[("Redis")]
    App1 & App2 -->|"images"| Files["Shared folder or S3"]

    Redis <-->|"take job, stream reply"| Worker["AI worker (BullMQ)"]
    Worker -->|"ask"| AI["Claude API or mock"]
    Worker -->|"save reply"| Mongo
```

Code layers: **routes → controllers** (request and response only) **→ services** (logic) **→ models**.

**What happens when someone sends a message**
1. The browser sends `message:send` over its socket, for example to app1.
2. app1 checks the data, the rate limit and that the user is a member, then saves the message in Mongo.
3. app1 emits `message:new` to the room. The Redis adapter passes it to app2, so users there get it too.
4. For `@ai`, app1 also adds a job to the queue. The worker calls the AI and streams the reply to the room through Redis.

## Run it

You need Docker Desktop. All commands are for PowerShell.

```powershell
Copy-Item .env.example .env     # first time only (it overwrites .env); then set JWT_SECRET to a long random string
docker compose up -d --build
docker compose restart nginx    # needed after a rebuild: Nginx looks up container addresses only when it starts
```

Open http://localhost:8080. Without an `ANTHROPIC_API_KEY` the AI gives free mock replies.

**For development** (needs Node 22). Run the last three in separate terminals:

```powershell
docker compose up -d mongo redis
npm install
npm install --prefix client

npm start                       # backend on port 5000
npm run worker                  # AI worker
npm run dev --prefix client     # React on http://localhost:5173
```

**Tests** (Mongo and Redis must be running):

```powershell
npm test
npm test --prefix client
```

All settings are listed in `.env.example`.

**Deploy:** see [DEPLOY.md](DEPLOY.md) for Render's free plan.

## Key design decisions

| Decision | Why |
|---|---|
| Redis adapter for Socket.io | Each server only knows its own sockets. Redis Pub/Sub passes events between servers. |
| Sticky sessions (`ip_hash`) for sockets only | A Socket.io handshake can take several requests that must reach the same server. REST keeps no state, so it uses round-robin. |
| AI runs in a queue and a separate worker | AI calls are slow and can fail. The chat servers stay fast, and BullMQ retries with a growing delay. |
| Cache only the latest page of messages | Everyone loads it when they open a room. A new message deletes the cached page. |
| Cursor pagination (`_id < before`) | It stays fast on old pages, and new messages don't shift the pages like `skip` would. |
| Same interface for Claude/mock AI and S3/local files | The rest of the code doesn't change, and tests need no API keys. |
| `userId` always comes from the JWT | A user can't pretend to be someone else by changing the request body. |
| If Redis is down, REST keeps working | Messages come from Mongo and rate limits are skipped. AI and events between servers stop until Redis is back. |

## Running in production

- **Logs:** JSON lines from pino. Each request has an id, also sent as `X-Request-Id`, so a bug report can be matched
  to its log line. Headers are not logged, because they contain the JWT.
- **`GET /health`:** `ok` (200), `degraded` when only Redis is down (200), `error` when Mongo is down (503).
- **Graceful shutdown:** on SIGTERM a server stops new connections, finishes running requests, then closes Redis and
  Mongo. The worker finishes its running AI jobs. After 10 seconds the process exits anyway.
- **Security headers:** helmet, with a Content-Security-Policy that only allows our own scripts.
- **CORS:** only the websites in `CORS_ORIGINS` may call the API from a browser. Our own site doesn't need an entry.

## Load test

`scripts/loadTest.js` uses k6: 50 users keep loading the latest messages of one room for 20 seconds,
through Nginx and 2 app containers.

| Latest page | Requests/s | Average | p95 | Failed |
|---|---|---|---|---|
| From Redis cache (`limit=20`) | 1110 | 44 ms | 109 ms | 0% |
| From Mongo (`limit=19`, not cached) | 622 | 78 ms | 138 ms | 0% |

With the cache, the app served about 1.8x more requests. Every request still reads Mongo once,
for the membership check. One run each, with k6, the apps and the databases all on the same laptop.

Run it (PowerShell, after `docker compose up -d --build`). It adds a `loadtest-...` user and room to the dev database:

```powershell
docker run --rm --network chat-app_default -e LIMIT=20 -v "${PWD}/scripts:/scripts" grafana/k6 run /scripts/loadTest.js
docker run --rm --network chat-app_default -e LIMIT=19 -v "${PWD}/scripts:/scripts" grafana/k6 run /scripts/loadTest.js
```

## Known tradeoff: message order across servers

History is sorted by `_id`. An ObjectId starts with a timestamp in whole seconds, followed by a value that is
random for each server process. So two messages sent through different servers within the same second
can appear in the wrong order in history. No message is lost, and messages from one server stay in order.

We accept this for now because one `_id` keeps the cursor and the index simple.

**Fix:** sort by `createdAt` (milliseconds), then `_id` to break ties. The cursor must then hold both values,
and the index becomes `{ room: 1, createdAt: -1, _id: -1 }`. The server clocks must also be in sync.
