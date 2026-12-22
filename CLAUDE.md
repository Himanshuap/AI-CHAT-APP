# CLAUDE.md — AI Chat App

## About me
I'm preparing for SDE-1 interviews. You build the code, and I must be able to explain every part of it.
- Keep it minimal: only what the current phase needs. No extra features, no extra libraries unless the phase needs them.
- Simple, readable code over clever code. Short comments only where the "why" isn't obvious.

## Stack
Node 22, Express 5, MongoDB + Mongoose, Socket.io, Zod, JWT + bcryptjs, Jest + Supertest, Docker Compose.
I'm on Windows + PowerShell, so give me PowerShell commands.

## Architecture (keep it)
routes → controllers (req/res only) → services (logic, never touch req/res) → models
- Errors: services throw httpError(message, status). The error handler in app.js turns them into JSON.
- Validation: Zod schemas in src/validators/schemas.js, used through src/middleware/validate.js.
- Auth: src/middleware/auth.js (REST) and src/sockets/socketAuth.js (sockets).
  The userId always comes from the verified token, never from the request body.
- Membership checks: roomService.assertMember (404 room not found / 403 not a member), reused everywhere a room is used.

## Rules
- Build ONE phase from ROADMAP.md at a time. Then STOP and wait for me.
- Secrets only in .env. Never print, log or commit .env.
  If a new env variable is needed, add it to .env.example with a fake value and tell me what to put in .env.
- Dev database: local Mongo in Docker (`docker compose up -d mongo`).
  Tests use MONGO_URL_TEST (database chatapp_test), never the dev database.
- Before saying a phase is done: run `npm test` and start the app; fix every error. Add or update tests for what you built.
- Don't run git commit or git push. I do that myself.
- Don't rewrite or delete working code from earlier phases unless the phase needs it. If you do, tell me why.

## When a phase is done, reply with
1. What you built (3–5 lines, plain English)
2. Files created/changed, one line each on why
3. Exact PowerShell commands to test it myself, and what I should see
4. Anything I must set up (env variable, account, API key)
5. Mark the phase as done (✅) in ROADMAP.md
