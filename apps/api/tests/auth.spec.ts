import "./setup-env.js";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "../src/app.js";
import { loadAppConfig } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import { runMigrations } from "../src/db/run-migrations.js";

type App = Awaited<ReturnType<typeof buildApp>>;
type Response = Awaited<ReturnType<typeof request>>;

const COOKIE = "archanalyzer_session";
const PASSWORD = "correct horse battery";
const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../migrations"
);

let app: App;

before(async () => {
  await runMigrations(pool, migrationsDir);
  app = await buildApp(loadAppConfig({}));
});

after(async () => {
  await app.close();
  await pool.end();
});

const newEmail = () => `user-${crypto.randomUUID()}@example.com`;

// The rate limit is per IP address, so each request gets its own by default.
let lastIp = 0;
const newIp = () => `10.0.${lastIp >> 8}.${lastIp++ & 255}`;

function request(
  method: "GET" | "POST" | "OPTIONS",
  url: string,
  options: {
    body?: object;
    token?: string;
    ip?: string;
    headers?: Record<string, string>;
    target?: App;
  } = {}
) {
  return (options.target ?? app).inject({
    method,
    url,
    payload: options.body,
    cookies: options.token ? { [COOKIE]: options.token } : undefined,
    headers: options.headers,
    remoteAddress: options.ip ?? newIp(),
  });
}

function sessionCookie(response: Response) {
  const cookie = response.cookies.find(({ name }) => name === COOKIE);
  assert.ok(cookie, "expected a session cookie");
  return cookie;
}

async function register(email = newEmail(), password = PASSWORD) {
  const response = await request("POST", "/api/auth/register", {
    body: { email, name: "Test User", password },
  });
  assert.equal(response.statusCode, 201);
  return { email, token: sessionCookie(response).value, user: response.json().user };
}

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

describe("registration", () => {
  it("creates the user and starts a session", async () => {
    const email = newEmail();
    const response = await request("POST", "/api/auth/register", {
      body: { email: ` ${email.toUpperCase()} `, name: "Test User", password: PASSWORD },
    });

    assert.equal(response.statusCode, 201);
    const { user } = response.json();
    assert.deepEqual(Object.keys(user).sort(), ["created_at", "email", "id", "name"]);
    assert.equal(user.email, email);

    const me = await request("GET", "/api/auth/me", { token: sessionCookie(response).value });
    assert.equal(me.statusCode, 200);
    assert.deepEqual(me.json(), { user });
  });

  it("stores only hashes of the password and the session token", async () => {
    const { token, user } = await register();
    const users = await pool.query("SELECT password_hash FROM users WHERE id = $1", [user.id]);
    const sessions = await pool.query("SELECT token_hash FROM sessions WHERE user_id = $1", [user.id]);

    assert.match(users.rows[0].password_hash, /^\$2[aby]\$10\$/);
    assert.deepEqual(sessions.rows, [{ token_hash: hash(token) }]);
  });

  it("rejects an email that is already registered, ignoring case", async () => {
    const { email } = await register();
    const response = await request("POST", "/api/auth/register", {
      body: { email: email.toUpperCase(), name: "Someone Else", password: PASSWORD },
    });

    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.json(), { error: "Email is already registered" });
    assert.equal(response.cookies.length, 0);
  });

  const invalid: [string, string, object][] = [
    ["malformed email", "email", { email: "not-an-email" }],
    ["email over 254 characters", "email", { email: `${"a".repeat(250)}@example.com` }],
    ["missing email", "email", { email: undefined }],
    ["short name", "name", { name: "A" }],
    ["NUL character in name", "name", { name: "Test\u0000User" }],
    ["short password", "password", { password: "12345" }],
    ["non-text password", "password", { password: 12345678 }],
  ];
  for (const [label, field, change] of invalid) {
    it(`rejects a ${label}`, async () => {
      const response = await request("POST", "/api/auth/register", {
        body: { email: newEmail(), name: "Test User", password: PASSWORD, ...change },
      });

      assert.equal(response.statusCode, 400);
      assert.deepEqual(Object.keys(response.json().details), [field]);
    });
  }

  it("rejects a missing body and malformed JSON", async () => {
    assert.equal((await request("POST", "/api/auth/register")).statusCode, 400);

    const malformed = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { "content-type": "application/json" },
      payload: "{",
      remoteAddress: newIp(),
    });
    assert.equal(malformed.statusCode, 400);
  });
});

describe("password byte length", () => {
  const registerWith = (password: string) =>
    request("POST", "/api/auth/register", {
      body: { email: newEmail(), name: "Test User", password },
    });

  it("accepts exactly 72 bytes", async () => {
    assert.equal((await registerWith("a".repeat(72))).statusCode, 201);
    assert.equal((await registerWith("ש".repeat(36))).statusCode, 201);
  });

  it("rejects 73 bytes, and counts bytes rather than characters", async () => {
    for (const password of ["a".repeat(73), "ש".repeat(37), "🔒".repeat(19)]) {
      const response = await registerWith(password);
      assert.equal(response.statusCode, 400);
      assert.match(response.json().details.password[0], /at most 72 bytes/);
    }
  });

  it("does not accept a longer password that shares the first 72 bytes", async () => {
    const password = "a".repeat(72);
    const { email } = await register(newEmail(), password);
    const login = (value: string) =>
      request("POST", "/api/auth/login", { body: { email, password: value } });

    assert.equal((await login(password)).statusCode, 200);
    assert.equal((await login(`${password}x`)).statusCode, 400);
  });
});

describe("login", () => {
  it("accepts the correct credentials and starts a new session", async () => {
    const { email, token, user } = await register();
    const response = await request("POST", "/api/auth/login", {
      body: { email, password: PASSWORD },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { user });
    const newToken = sessionCookie(response).value;
    assert.notEqual(newToken, token);
    assert.equal((await request("GET", "/api/auth/me", { token: newToken })).statusCode, 200);
  });

  it("answers a wrong password and an unknown email identically", async () => {
    const { email } = await register();
    for (const body of [
      { email, password: "wrong password" },
      { email: newEmail(), password: PASSWORD },
    ]) {
      const response = await request("POST", "/api/auth/login", { body });
      assert.equal(response.statusCode, 401);
      assert.deepEqual(response.json(), { error: "Invalid email or password" });
      assert.equal(response.cookies.length, 0);
    }
  });

  it("removes the user's expired sessions", async () => {
    const { email, token, user } = await register();
    await pool.query("UPDATE sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE user_id = $1", [user.id]);
    const other = await register();

    await request("POST", "/api/auth/login", { body: { email, password: PASSWORD } });

    const old = await pool.query("SELECT 1 FROM sessions WHERE token_hash = $1", [hash(token)]);
    assert.equal(old.rows.length, 0);
    assert.equal((await request("GET", "/api/auth/me", { token: other.token })).statusCode, 200);
  });
});

describe("sessions", () => {
  it("rejects a missing or unknown session token", async () => {
    for (const token of [undefined, "0".repeat(64)]) {
      const response = await request("GET", "/api/auth/me", { token });
      assert.equal(response.statusCode, 401);
      assert.deepEqual(response.json(), { error: "Unauthorized" });
    }
  });

  it("lasts 7 days and is rejected once expired", async () => {
    const { token } = await register();
    const { rows } = await pool.query(
      "SELECT EXTRACT(EPOCH FROM expires_at - NOW())::float AS seconds FROM sessions WHERE token_hash = $1",
      [hash(token)]
    );
    assert.ok(Math.abs(rows[0].seconds - 7 * 24 * 3600) < 60);
    assert.equal((await request("GET", "/api/auth/me", { token })).statusCode, 200);

    await pool.query("UPDATE sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = $1", [hash(token)]);
    assert.equal((await request("GET", "/api/auth/me", { token })).statusCode, 401);
  });

  it("logout deletes that session only and clears the cookie", async () => {
    const { email, token } = await register();
    const second = await request("POST", "/api/auth/login", { body: { email, password: PASSWORD } });

    const response = await request("POST", "/api/auth/logout", { token });

    assert.equal(response.statusCode, 200);
    const cleared = sessionCookie(response);
    assert.equal(cleared.value, "");
    assert.equal(cleared.expires?.getTime(), 0);
    // Replaying the old token must fail even though the client still has it.
    assert.equal((await request("GET", "/api/auth/me", { token })).statusCode, 401);
    assert.equal(
      (await request("GET", "/api/auth/me", { token: sessionCookie(second).value })).statusCode,
      200
    );
  });

  it("logout without a session succeeds", async () => {
    assert.equal((await request("POST", "/api/auth/logout")).statusCode, 200);
  });

  for (const cookieSecure of [false, true]) {
    it(`sets and clears the cookie with Secure ${cookieSecure ? "on" : "off"}`, async () => {
      const target = await buildApp({ ...loadAppConfig({}), cookieSecure });
      try {
        const created = await request("POST", "/api/auth/register", {
          target,
          body: { email: newEmail(), name: "Test User", password: PASSWORD },
        });
        const cookie = sessionCookie(created);
        const cleared = sessionCookie(
          await request("POST", "/api/auth/logout", { target, token: cookie.value })
        );
        for (const { httpOnly, sameSite, path, secure } of [cookie, cleared]) {
          assert.deepEqual(
            { httpOnly, sameSite, path, secure: Boolean(secure) },
            { httpOnly: true, sameSite: "Lax", path: "/", secure: cookieSecure }
          );
        }
      } finally {
        await target.close();
      }
    });
  }
});

describe("rate limiting", () => {
  for (const route of ["login", "register"]) {
    it(`blocks the 11th ${route} attempt from one IP address only`, async () => {
      const url = `/api/auth/${route}`;
      const ip = newIp();
      for (let attempt = 1; attempt <= 10; attempt++) {
        assert.equal((await request("POST", url, { ip, body: {} })).statusCode, 400);
      }

      const blocked = await request("POST", url, { ip, body: {} });
      assert.equal(blocked.statusCode, 429);
      assert.match(blocked.json().error, /^Rate limit exceeded/);
      assert.ok(Number(blocked.headers["retry-after"]) > 0);

      assert.equal((await request("POST", url, { body: {} })).statusCode, 400);
      assert.equal((await request("GET", "/api/auth/me", { ip })).statusCode, 401);
    });
  }

  it("ignores X-Forwarded-For unless a proxy is configured", async () => {
    const statusAfter = async (target: App, forwardedFor: (attempt: number) => string) => {
      const ip = newIp();
      let status = 0;
      for (let attempt = 1; attempt <= 11; attempt++) {
        const response = await request("POST", "/api/auth/login", {
          target,
          ip,
          body: {},
          headers: { "x-forwarded-for": forwardedFor(attempt) },
        });
        status = response.statusCode;
      }
      return status;
    };
    const proxied = await buildApp({ ...loadAppConfig({}), trustProxy: "10.0.0.0/8" });
    try {
      // Without a proxy the header is attacker-controlled and must not help.
      assert.equal(await statusAfter(app, (n) => `203.0.113.${n}`), 429);
      // Behind a trusted proxy, the entry it appended is the real client address.
      assert.equal(await statusAfter(proxied, (n) => `203.0.113.${n}`), 400);
      assert.equal(await statusAfter(proxied, (n) => `198.51.100.${n}, 203.0.113.99`), 429);
    } finally {
      await proxied.close();
    }
  });
});

describe("CORS", () => {
  const ORIGIN = "http://localhost:5173";

  it("allows the frontend origin with credentials", async () => {
    const response = await request("GET", "/api/health", { headers: { origin: ORIGIN } });
    assert.equal(response.headers["access-control-allow-origin"], ORIGIN);
    assert.equal(response.headers["access-control-allow-credentials"], "true");
  });

  it("answers the preflight request of the frontend", async () => {
    const response = await request("OPTIONS", "/api/auth/login", {
      headers: {
        origin: ORIGIN,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });
    assert.equal(response.statusCode, 204);
    assert.equal(response.headers["access-control-allow-origin"], ORIGIN);
    assert.equal(response.headers["access-control-allow-headers"], "content-type");
  });

  for (const origin of ["https://evil.example", "http://localhost:5174", "https://localhost:5173", "http://localhost:5173.evil.example", "null"]) {
    it(`does not allow ${origin}`, async () => {
      for (const method of ["GET", "OPTIONS"] as const) {
        const response = await request(method, "/api/health", {
          headers: { origin, "access-control-request-method": "GET" },
        });
        assert.equal(response.headers["access-control-allow-origin"], undefined);
      }
    });
  }

  it("uses the configured origins instead of the default", async () => {
    const target = await buildApp({ ...loadAppConfig({}), corsOrigins: ["https://app.example.com"] });
    try {
      const allowed = await request("GET", "/health", { target, headers: { origin: "https://app.example.com" } });
      const rejected = await request("GET", "/health", { target, headers: { origin: ORIGIN } });
      assert.equal(allowed.headers["access-control-allow-origin"], "https://app.example.com");
      assert.equal(rejected.headers["access-control-allow-origin"], undefined);
    } finally {
      await target.close();
    }
  });
});

describe("error handling", () => {
  it("hides internal details from a 500 response", async (t) => {
    t.mock.method(pool, "query", async () => {
      throw new Error("secret connection details");
    });
    const response = await request("GET", "/api/auth/me", { token: "a" });
    assert.equal(response.statusCode, 500);
    assert.deepEqual(response.json(), { error: "Internal Server Error" });
  });

  it("survives the loss of an idle database connection", () => {
    // An "error" event without a listener would throw here and crash the process.
    assert.doesNotThrow(() => pool.emit("error", new Error("connection lost")));
  });
});
