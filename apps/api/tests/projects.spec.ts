import "./setup-env.js";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { buildApp } from "../src/app.js";
import { loadAppConfig } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import { migrateTestDatabase } from "./migrate-test-db.js";

type Method = "GET" | "POST" | "PATCH" | "DELETE" | "OPTIONS";

const COOKIE = "archanalyzer_session";
const UNKNOWN_ID = "3f0c1f0e-6f0a-4b8e-9d7a-0123456789ab";

let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  await migrateTestDatabase();
  app = await buildApp(loadAppConfig({}));
});

after(async () => {
  await app.close();
  await pool.end();
});

function request(
  method: Method,
  url: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  return app.inject({
    method,
    url,
    payload: options.body as object | undefined,
    cookies: options.token ? { [COOKIE]: options.token } : undefined,
    headers: options.headers,
  });
}

// Registration is rate limited per IP address, so each user registers from a new one.
let lastIp = 0;
async function newUser() {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: {
      email: `user-${crypto.randomUUID()}@example.com`,
      name: "Test User",
      password: "correct horse battery",
    },
    remoteAddress: `10.1.0.${++lastIp}`,
  });
  assert.equal(response.statusCode, 201);
  const token = response.cookies.find(({ name }) => name === COOKIE)?.value;
  assert.ok(token);
  return { token, id: response.json().user.id as string };
}

async function createProject(token: string, body: object = { name: "Online Store" }) {
  const response = await request("POST", "/api/projects", { token, body });
  assert.equal(response.statusCode, 201);
  return response.json().project;
}

async function listNames(token: string) {
  const response = await request("GET", "/api/projects", { token });
  assert.equal(response.statusCode, 200);
  return response.json().projects.map((project: { name: string }) => project.name);
}

describe("project routes without a valid session", () => {
  const routes: [Method, string, object?][] = [
    ["POST", "/api/projects", { name: "Online Store" }],
    ["GET", "/api/projects"],
    ["GET", `/api/projects/${UNKNOWN_ID}`],
    ["PATCH", `/api/projects/${UNKNOWN_ID}`, { name: "Renamed" }],
    ["DELETE", `/api/projects/${UNKNOWN_ID}`],
  ];
  for (const [method, url, body] of routes) {
    it(`${method} ${url} returns 401`, async () => {
      for (const token of [undefined, "0".repeat(64)]) {
        const response = await request(method, url, { token, body });
        assert.equal(response.statusCode, 401);
        assert.deepEqual(response.json(), { error: "Unauthorized" });
      }
    });
  }

  it("rejects an expired session", async () => {
    const user = await newUser();
    await pool.query("UPDATE sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE user_id = $1", [user.id]);
    assert.equal((await request("GET", "/api/projects", { token: user.token })).statusCode, 401);
  });
});

describe("creating a project", () => {
  it("returns the project and saves it for the logged-in user", async () => {
    const { token, id: userId } = await newUser();
    const response = await request("POST", "/api/projects", {
      token,
      body: { name: "  Online Store  ", description: "First line\nSecond line" },
    });

    assert.equal(response.statusCode, 201);
    const { project } = response.json();
    assert.deepEqual(Object.keys(project).sort(), ["created_at", "description", "id", "name", "updated_at"]);
    assert.equal(project.name, "Online Store");
    assert.equal(project.description, "First line\nSecond line");
    assert.equal(project.created_at, project.updated_at);

    const saved = await pool.query("SELECT user_id FROM projects WHERE id = $1", [project.id]);
    assert.deepEqual(saved.rows, [{ user_id: userId }]);
  });

  it("uses an empty description by default", async () => {
    const { token } = await newUser();
    assert.equal((await createProject(token)).description, "");
  });

  it("accepts the longest name and description", async () => {
    const { token } = await newUser();
    const project = await createProject(token, { name: "n".repeat(60), description: "d".repeat(200) });
    assert.equal(project.name.length, 60);
    assert.equal(project.description.length, 200);
  });

  it("ignores a user_id in the request", async () => {
    const owner = await newUser();
    const other = await newUser();
    await createProject(owner.token, { name: "Mine", user_id: other.id });

    assert.deepEqual(await listNames(owner.token), ["Mine"]);
    assert.deepEqual(await listNames(other.token), []);
  });
});

const invalidFields: [string, string, object][] = [
  ["blank name", "name", { name: "   " }],
  ["name over 60 characters", "name", { name: "n".repeat(61) }],
  ["control character in the name", "name", { name: "Online\nStore" }],
  ["NUL in the name", "name", { name: "Online\u0000Store" }],
  ["name that is not text", "name", { name: 123 }],
  ["null name", "name", { name: null }],
  ["description over 200 characters", "description", { description: "d".repeat(201) }],
  ["NUL in the description", "description", { description: "a\u0000b" }],
  ["description that is not text", "description", { description: [] }],
];

describe("validation", () => {
  for (const [label, field, change] of invalidFields) {
    it(`rejects a ${label} on create and update`, async () => {
      const { token } = await newUser();
      const project = await createProject(token);
      const responses = [
        await request("POST", "/api/projects", { token, body: { name: "Another", ...change } }),
        await request("PATCH", `/api/projects/${project.id}`, { token, body: change }),
      ];
      for (const response of responses) {
        assert.equal(response.statusCode, 400);
        assert.equal(response.json().error, "Invalid input");
        assert.deepEqual(Object.keys(response.json().details), [field]);
      }
      assert.deepEqual(await listNames(token), ["Online Store"]);
    });
  }

  it("rejects a create request without a name or a body", async () => {
    const { token } = await newUser();
    for (const body of [{}, undefined]) {
      assert.equal((await request("POST", "/api/projects", { token, body })).statusCode, 400);
    }
  });

  it("rejects an update that changes nothing", async () => {
    const { token } = await newUser();
    const project = await createProject(token);
    for (const body of [{}, undefined, { user_id: UNKNOWN_ID }]) {
      const response = await request("PATCH", `/api/projects/${project.id}`, { token, body });
      assert.equal(response.statusCode, 400);
      assert.equal(typeof response.json().error, "string");
    }
  });
});

describe("listing projects", () => {
  it("returns an empty list for a new user", async () => {
    const { token } = await newUser();
    assert.deepEqual(await listNames(token), []);
  });

  it("puts the most recently updated project first", async () => {
    const { token } = await newUser();
    const first = await createProject(token, { name: "First" });
    await createProject(token, { name: "Second" });
    await createProject(token, { name: "Third" });
    assert.deepEqual(await listNames(token), ["Third", "Second", "First"]);

    await request("PATCH", `/api/projects/${first.id}`, { token, body: { description: "changed" } });
    assert.deepEqual(await listNames(token), ["First", "Third", "Second"]);
  });
});

describe("reading, changing and deleting a project", () => {
  it("returns one project", async () => {
    const { token } = await newUser();
    const project = await createProject(token);
    const response = await request("GET", `/api/projects/${project.id}`, { token });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { project });
  });

  it("changes only the fields that were sent", async () => {
    const { token } = await newUser();
    const project = await createProject(token, { name: "Store", description: "Old" });
    const patch = async (body: object) => {
      const response = await request("PATCH", `/api/projects/${project.id}`, { token, body });
      assert.equal(response.statusCode, 200);
      return response.json().project;
    };

    const renamed = await patch({ name: " Shop " });
    assert.deepEqual([renamed.name, renamed.description], ["Shop", "Old"]);
    assert.equal(renamed.created_at, project.created_at);
    // Compared in the database, because JSON dates are rounded to milliseconds.
    const times = await pool.query("SELECT updated_at > created_at AS later FROM projects WHERE id = $1", [project.id]);
    assert.equal(times.rows[0].later, true);

    const cleared = await patch({ description: "" });
    assert.deepEqual([cleared.name, cleared.description], ["Shop", ""]);

    const both = await patch({ name: "Market", description: "New" });
    assert.deepEqual([both.name, both.description], ["Market", "New"]);
    const saved = await request("GET", `/api/projects/${project.id}`, { token });
    assert.deepEqual(saved.json().project, both);
  });

  it("deletes a project once", async () => {
    const { token } = await newUser();
    const project = await createProject(token);
    const url = `/api/projects/${project.id}`;

    const deleted = await request("DELETE", url, { token });
    assert.equal(deleted.statusCode, 204);
    assert.equal(deleted.body, "");
    assert.equal((await request("GET", url, { token })).statusCode, 404);
    assert.equal((await request("DELETE", url, { token })).statusCode, 404);
  });

  it("deletes a user's projects together with the user", async () => {
    const { token, id } = await newUser();
    const project = await createProject(token);
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
    const result = await pool.query("SELECT 1 FROM projects WHERE id = $1", [project.id]);
    assert.equal(result.rows.length, 0);
  });
});

describe("project names", () => {
  const DUPLICATE = { error: "A project with this name already exists" };

  it("are unique per user, ignoring case and outer spaces", async () => {
    const { token } = await newUser();
    await createProject(token, { name: "Online Store" });
    const other = await createProject(token, { name: "Library" });

    for (const response of [
      await request("POST", "/api/projects", { token, body: { name: " ONLINE store " } }),
      await request("PATCH", `/api/projects/${other.id}`, { token, body: { name: "online STORE" } }),
    ]) {
      assert.equal(response.statusCode, 409);
      assert.deepEqual(response.json(), DUPLICATE);
    }
    assert.deepEqual(await listNames(token), ["Library", "Online Store"]);
  });

  it("stay unique when two requests arrive together", async () => {
    const { token } = await newUser();
    const responses = await Promise.all(
      ["Store", "STORE"].map((name) => request("POST", "/api/projects", { token, body: { name } }))
    );
    assert.deepEqual(responses.map(({ statusCode }) => statusCode).sort(), [201, 409]);
  });

  it("can change case, and can be reused after a delete", async () => {
    const { token } = await newUser();
    const project = await createProject(token, { name: "store" });
    const url = `/api/projects/${project.id}`;
    assert.equal((await request("PATCH", url, { token, body: { name: "Store" } })).statusCode, 200);
    await request("DELETE", url, { token });
    await createProject(token, { name: "store" });
  });

  it("can be the same for two users", async () => {
    const [first, second] = [await newUser(), await newUser()];
    await createProject(first.token);
    await createProject(second.token);
  });
});

describe("another user's project", () => {
  it("looks exactly like a missing project or an invalid id, and stays unchanged", async () => {
    const [owner, intruder] = [await newUser(), await newUser()];
    const project = await createProject(owner.token);

    for (const id of [project.id, UNKNOWN_ID, "not-a-uuid", "1' OR '1'='1"]) {
      const url = `/api/projects/${encodeURIComponent(id)}`;
      for (const response of [
        await request("GET", url, { token: intruder.token }),
        await request("PATCH", url, { token: intruder.token, body: { name: "Stolen" } }),
        await request("DELETE", url, { token: intruder.token }),
      ]) {
        assert.equal(response.statusCode, 404);
        assert.deepEqual(response.json(), { error: "Not Found" });
      }
    }

    assert.deepEqual(await listNames(intruder.token), []);
    const unchanged = await request("GET", `/api/projects/${project.id}`, { token: owner.token });
    assert.deepEqual(unchanged.json(), { project });
  });
});

describe("CORS for project routes", () => {
  const preflight = (method: string, origin: string) =>
    request("OPTIONS", `/api/projects/${UNKNOWN_ID}`, {
      headers: { origin, "access-control-request-method": method },
    });

  for (const method of ["PATCH", "DELETE"]) {
    it(`allows a ${method} preflight from the frontend only`, async () => {
      const allowed = await preflight(method, "http://localhost:5173");
      assert.equal(allowed.statusCode, 204);
      assert.equal(allowed.headers["access-control-allow-origin"], "http://localhost:5173");
      assert.equal(allowed.headers["access-control-allow-credentials"], "true");
      const methods = String(allowed.headers["access-control-allow-methods"]).split(/, */);
      assert.ok(methods.includes(method));

      const rejected = await preflight(method, "https://evil.example");
      assert.equal(rejected.headers["access-control-allow-origin"], undefined);
    });
  }
});
