# ArchAnalyzer API

Fastify 5 and PostgreSQL backend. Requires Node.js 22 and PostgreSQL 13 or later.
Run every command below in `apps/api`.

## Setup

1. Create a development database and a disposable test database:

   ```bash
   createdb -U postgres archanalyzer
   createdb -U postgres archanalyzer_test
   ```

2. Copy `.env.example` to `.env` and fill in your own user and password.
   Git ignores `.env`; never commit it.

3. Install, create the tables and start the server:

   ```bash
   npm ci
   npm run migrate
   npm run dev
   ```

   `http://localhost:4000/api/health` should return `"ok": true`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start with automatic reload |
| `npm run typecheck` | Check the types of the source and the tests |
| `npm run build` | Compile into `dist/` |
| `npm start` | Run the compiled server |
| `npm run migrate` | Apply new files from `migrations/` |
| `npm test` | Run the tests against the test database |

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | | Database used by the server and `npm run migrate` |
| `TEST_DATABASE_URL` | For tests | | Disposable database, must be named `archanalyzer_test` |
| `PORT`, `HOST` | No | `4000`, `127.0.0.1` | Address the server listens on |
| `CORS_ORIGINS` | No | `http://localhost:5173` | Comma-separated frontend origins, without a trailing slash |
| `COOKIE_SECURE` | No | `true` if `NODE_ENV=production`, otherwise `false` | Send the session cookie over HTTPS only |
| `TRUST_PROXY` | Behind a proxy | none | Address or CIDR range of the reverse proxy, used to find the real client IP |

## Tests

The tests create tables and rows. They use only `TEST_DATABASE_URL`, never fall
back to `DATABASE_URL`, and refuse any database not named `archanalyzer_test`.
Never point it at a server that holds production or shared data.

## Deployment

- Serve the API over HTTPS with `NODE_ENV=production`, and set `CORS_ORIGINS`.
- The session cookie is `SameSite=Lax`, so the frontend and the API must share
  a site, for example `app.example.com` and `api.example.com`.
- Set `TRUST_PROXY` if the API runs behind a reverse proxy.
- Apply migrations after a build with `node dist/db/migrate.js`. Run one
  migration process at a time.
- Rate limits (10 logins per 5 minutes and 10 registrations per 15 minutes, per
  IP address) are kept in memory, so each server process counts separately and
  a restart resets them.
