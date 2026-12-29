import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";

describe("GET /api/health", () => {
  it("returns 200 and service status", async () => {
    const app = await buildApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/health",
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, "archanalyzer-api");
    assert.equal(typeof body.timestamp, "string");

    await app.close();
  });
});