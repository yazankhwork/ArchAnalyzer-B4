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

## Routes

Requests and responses use JSON. Errors look like `{ "error": "..." }`; invalid
fields may also be listed under `details`.

| Route | Purpose | Success |
| --- | --- | --- |
| `GET /api/health` | Check the server and the database | `200` |
| `POST /api/auth/register` | Create an account and log in | `201 { user }` |
| `POST /api/auth/login` | Log in | `200 { user }` |
| `POST /api/auth/logout` | End the session | `200 { ok }` |
| `GET /api/auth/me` | The logged-in user | `200 { user }` |
| `POST /api/projects` | Create a project | `201 { project }` |
| `GET /api/projects` | The user's projects, newest update first | `200 { projects }` |
| `GET /api/projects/:id` | One project | `200 { project }` |
| `PATCH /api/projects/:id` | Change the name, the description or both | `200 { project }` |
| `DELETE /api/projects/:id` | Delete a project | `204`, no body |

A project is `{ id, name, description, created_at, updated_at }`.

- `name`: 1 to 60 characters after trimming, without control characters. It is
  unique per user, ignoring case.
- `description`: optional, up to 200 characters.

Every project route needs the session cookie and works only on the logged-in
user's projects.

| Status | Meaning |
| --- | --- |
| `400` | Invalid input, or a `PATCH` without a name or a description |
| `401` | Not logged in |
| `404` | No such project, an invalid id, or another user's project |
| `409` | The user already has a project with this name |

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
