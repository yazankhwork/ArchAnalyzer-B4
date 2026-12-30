import "./setup-env.js";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";

let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  app = await buildApp();
});

after(async () => {
  await app.close();
  await pool.end();
});

describe("health endpoints", () => {
  it("uses only the test database", async () => {
    const result = await pool.query("SELECT current_database() AS name");
    assert.equal(result.rows[0].name, "archanalyzer_test");
  });

  for (const url of ["/api/health", "/health"]) {
    it(`GET ${url} returns 200 and service status`, async () => {
      const response = await app.inject({ method: "GET", url });

      assert.equal(response.statusCode, 200);
      const { timestamp, ...body } = response.json();
      assert.deepEqual(body, {
        ok: true,
        service: "archanalyzer-api",
        db: "connected",
      });
      assert.equal(typeof timestamp, "string");
    });

    it(`POST ${url} does not return success`, async () => {
      const response = await app.inject({ method: "POST", url });
      assert.equal(response.statusCode, 404);
    });
  }
});

describe("unknown paths", () => {
  it("return a JSON 404", async () => {
    const response = await app.inject({ method: "GET", url: "/does-not-exist" });

    assert.equal(response.statusCode, 404);
    assert.match(String(response.headers["content-type"]), /^application\/json/);
    assert.deepEqual(response.json(), { error: "Not Found" });
  });
});
