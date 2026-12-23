# Deploy on Render (free plan)

One Render web service, built from the `Dockerfile`, runs everything: the React app, the API, Socket.io and the AI worker.

| Part | Where |
|---|---|
| App + AI worker | Render web service (Docker, free) |
| Redis | Render Key Value (free) |
| MongoDB | MongoDB Atlas (free cluster) |

Nginx and the second app container are only for docker-compose. Render has its own load balancer.

## 1. MongoDB Atlas

1. Create a free cluster and a database user. A password with only letters and numbers is easiest:
   other characters must be URL-encoded (`@` becomes `%40`).
2. **Network Access:** add `0.0.0.0/0`, because a free Render service has no fixed IP of its own.
   The database is then protected only by its password, so use a long random one.
3. Copy the connection string and add the database name `chatapp` before the `?`.

## 2. Render Key Value

1. **New → Key Value**, plan **Free**, in the **same region** you will use for the web service.
2. Set the **maxmemory policy** to `noeviction`. With other policies Redis may delete queued AI jobs when it is full.
3. Copy the **Internal** URL.

## 3. Render web service

1. Push the code to GitHub. **New → Web Service**, choose the repository.
2. Language **Docker**, plan **Free**, same region as Key Value.
   If this folder is not the root of the repository, set **Root Directory** to it.
3. Leave the Docker command empty: the `Dockerfile` already starts the server.
4. Set **Health Check Path** to `/health`.
5. Add the variables below and deploy.

## Environment variables

Enter them in the Render dashboard, never in a file you commit. All values here are fake.

**Required**

| Name | Value | Why |
|---|---|---|
| `MONGO_URL` | `mongodb+srv://USER:PASSWORD@cluster0.example.mongodb.net/chatapp?retryWrites=true&w=majority` | Atlas connection string |
| `REDIS_URL` | `redis://red-xxxxxxxxxxxx:6379` | Internal URL of the Key Value instance |
| `JWT_SECRET` | a new long random string (command below) | Signs the login tokens. Don't reuse the local one |
| `JWT_EXPIRES_IN` | `7d` | How long a login lasts |
| `RUN_WORKER_IN_PROCESS` | `true` | Runs the AI worker inside the web server |
| `TRUST_PROXY` | `2` | Finds the user's real IP for the login limit. **Check it after the deploy** (below) |

**Optional**

| Name | Value | Why |
|---|---|---|
| `LOG_LEVEL` | `info` | Default is `info` |
| `CORS_ORIGINS` | leave out | Only for other websites that call this API |
| `ANTHROPIC_API_KEY` | `your-api-key` | Without it the AI gives free mock replies. With it, every `@ai` message costs money |
| `AI_MODEL` | `claude-opus-5-6` | Only used with an API key |
| `STORAGE_DRIVER` | `s3` | Keeps images. Without it they are lost on every restart |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | `your-access-key-id`, `your-secret-access-key` | Only for `s3` |
| `AWS_REGION`, `S3_BUCKET` | `ap-south-1`, `your-bucket-name` | Only for `s3` |

**Don't set `PORT`.** Render sets it (10000 by default) and the app listens on it.
`MONGO_URL_TEST` and `REDIS_URL_TEST` are only for tests.

Create a `JWT_SECRET` (PowerShell):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Another Redis provider:** `REDIS_URL` also accepts a password and TLS:
`rediss://default:PASSWORD@redis.example.com:6379` (`rediss` with two s = TLS).
Check its command limit first: an idle AI worker still asks Redis for jobs every few seconds.

## Check the deployment

Use your own URL:

```powershell
$url = "https://YOUR-APP.onrender.com"
Invoke-RestMethod "$url/health"     # status ok, mongo up, redis up
```

1. The Render log shows `AI worker running with MockProvider` (or `ClaudeProvider`).
2. Open the site in two browsers with two users in one room. Messages appear live in both.
3. Send `@ai hello`. A reply is streamed into the room.

### Check TRUST_PROXY

Render doesn't document how many proxies are in front of the app, so `2` is a starting value. Two tests:

**Too high?** Then anyone can fake their IP and get around the login limit. This sends 6 logins, each with a different fake IP:

```powershell
1..6 | ForEach-Object {
  curl.exe -s -o NUL -w "%{http_code}\n" -X POST "$url/auth/login" -H "X-Forwarded-For: 10.0.0.$_"
}
```

The 6th must be `429`. If it isn't, lower `TRUST_PROXY` by 1 and test again.

**Too low?** Then the app sees a proxy's IP, and different users share one limit. Right after the 6th request, log in from
another network (a phone on mobile data). It must work. If it says "Too many requests", raise `TRUST_PROXY` by 1
and repeat both tests.

## Limits of the free plan

- The service sleeps after 15 minutes without traffic. The next visit takes about a minute.
- The AI worker sleeps with it. Waiting AI jobs continue when the app wakes up.
- Free Key Value keeps data only in memory. A restart loses the cache, online status, limits and waiting AI jobs.
  Users, rooms and messages are safe in Atlas.
- Images on the local disk are lost on every deploy, restart or sleep. Use `STORAGE_DRIVER=s3` to keep them.
- The web server and the AI worker share one small CPU, and a crash stops both. That is why docker-compose
  keeps the worker separate.

Render's current limits: https://render.com/docs/free
