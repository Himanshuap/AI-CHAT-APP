# AI Chat App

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
