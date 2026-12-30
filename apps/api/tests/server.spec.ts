import "./setup-env.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePort, resolveHost } from "../src/config.js";

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function runServer(env: Record<string, string>) {
  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: apiDir,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "pipe"],
    timeout: 20_000,
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const [code] = await once(child, "close");
  return { code, stderr };
}

describe("PORT and HOST", () => {
  it("default to 4000 and 127.0.0.1", () => {
    assert.equal(parsePort(undefined), 4000);
    assert.equal(resolveHost(undefined), "127.0.0.1");
  });

  it("accept overrides", () => {
    assert.equal(parsePort("1"), 1);
    assert.equal(parsePort("65535"), 65535);
    assert.equal(resolveHost("0.0.0.0"), "0.0.0.0");
  });

  for (const value of ["", " ", "abc", "0", "-1", "65536", "80.5", "4000x", "1e3", "0x50"]) {
    it(`reject PORT ${JSON.stringify(value)}`, () => {
      assert.throws(() => parsePort(value), /Invalid PORT/);
    });
  }
});

describe("server startup", () => {
  it("exits with code 1 and a clear message when PORT is invalid", async () => {
    const { code, stderr } = await runServer({ PORT: "abc" });
    assert.equal(code, 1);
    assert.match(stderr, /Invalid PORT "abc"/);
  });

  it("exits with code 1 and a clear message when PORT is in use", async () => {
    const blocker = net.createServer().listen(0, "127.0.0.1");
    await once(blocker, "listening");
    const { port } = blocker.address() as net.AddressInfo;

    try {
      const { code, stderr } = await runServer({ PORT: String(port), HOST: "127.0.0.1" });
      assert.equal(code, 1);
      assert.match(stderr, new RegExp(`Port ${port} is already in use`));
    } finally {
      blocker.close();
    }
  });
});
