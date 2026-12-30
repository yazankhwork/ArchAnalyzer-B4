import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadAppConfig, parseCorsOrigins } from "../src/config.js";

describe("app configuration", () => {
  it("has safe localhost defaults", () => {
    assert.deepEqual(loadAppConfig({}), {
      corsOrigins: ["http://localhost:5173"],
      cookieSecure: false,
      trustProxy: false,
    });
  });

  it("accepts several CORS origins", () => {
    assert.deepEqual(parseCorsOrigins("https://a.example.com, http://localhost:5173"), [
      "https://a.example.com",
      "http://localhost:5173",
    ]);
  });

  for (const value of ["*", "null", "example.com", "https://a.example.com/", "ftp://a.example.com", "https://a.example.com,"]) {
    it(`rejects CORS_ORIGINS ${JSON.stringify(value)}`, () => {
      assert.throws(() => parseCorsOrigins(value), /Invalid CORS_ORIGINS/);
    });
  }

  it("turns secure cookies on in production, with an explicit override", () => {
    assert.equal(loadAppConfig({ NODE_ENV: "production" }).cookieSecure, true);
    assert.equal(loadAppConfig({ COOKIE_SECURE: "true" }).cookieSecure, true);
    assert.equal(
      loadAppConfig({ NODE_ENV: "production", COOKIE_SECURE: "false" }).cookieSecure,
      false
    );
    assert.throws(() => loadAppConfig({ COOKIE_SECURE: "yes" }), /Invalid COOKIE_SECURE/);
  });

  it("reads the trusted proxy addresses", () => {
    assert.equal(loadAppConfig({ TRUST_PROXY: "10.0.0.5" }).trustProxy, "10.0.0.5");
    assert.equal(loadAppConfig({ TRUST_PROXY: " " }).trustProxy, false);
  });
});
