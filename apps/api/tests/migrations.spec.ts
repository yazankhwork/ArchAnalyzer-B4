import "./setup-env.js";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Pool } from "pg";
import { pool as adminPool } from "../src/db/pool.js";
import { runMigrations } from "../src/db/run-migrations.js";

// Each test gets its own schema, so the real tables are never touched.
let schema: string;
let pool: Pool;
let dir: string;

async function tables() {
  const result = await adminPool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY 1",
    [schema]
  );
  return result.rows.map((row) => row.table_name);
}

async function applied() {
  const result = await adminPool.query(
    `SELECT filename FROM "${schema}".schema_migrations ORDER BY 1`
  );
  return result.rows.map((row) => row.filename);
}

const write = (file: string, sql: string) => fs.writeFile(path.join(dir, file), sql);

describe("runMigrations", () => {
  beforeEach(async () => {
    schema = `migration_test_${crypto.randomBytes(6).toString("hex")}`;
    await adminPool.query(`CREATE SCHEMA "${schema}"`);
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "archanalyzer-migrations-"));
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      options: `-c search_path=${schema}`,
      // Close a connection each time it is returned. Transaction statements sent
      // through pool.query() would then always land on different connections.
      maxUses: 1,
    });
  });

  afterEach(async () => {
    await pool.end();
    await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
    await fs.rm(dir, { recursive: true });
  });

  after(() => adminPool.end());

  it("applies files in order and skips them on the next run", async () => {
    await write("002_b.sql", "ALTER TABLE a ADD COLUMN extra TEXT;");
    await write("001_a.sql", "CREATE TABLE a (id INT);");

    await runMigrations(pool, dir);
    await runMigrations(pool, dir);

    assert.deepEqual(await applied(), ["001_a.sql", "002_b.sql"]);
    assert.deepEqual(await tables(), ["a", "schema_migrations"]);
  });

  it("rolls back every statement of a migration with an SQL error", async () => {
    await write("001_good.sql", "CREATE TABLE good (id INT);");
    await write("002_bad.sql", "CREATE TABLE partial (id INT); SELECT * FROM missing_table;");

    await assert.rejects(runMigrations(pool, dir), /missing_table/);

    assert.deepEqual(await tables(), ["good", "schema_migrations"]);
    assert.deepEqual(await applied(), ["001_good.sql"]);
  });

  it("rolls back the migration when recording it fails", async () => {
    // The SQL itself succeeds, but it makes the following INSERT INTO
    // schema_migrations fail. Only a real transaction can undo the table.
    await write(
      "001_conflict.sql",
      `CREATE TABLE partial (id INT);
       INSERT INTO schema_migrations (filename) VALUES ('001_conflict.sql');`
    );

    await assert.rejects(runMigrations(pool, dir), { code: "23505" });

    assert.deepEqual(await tables(), ["schema_migrations"]);
    assert.deepEqual(await applied(), []);
  });

  it("releases the client after success and after failure", async () => {
    await write("001_a.sql", "CREATE TABLE a (id INT);");
    await runMigrations(pool, dir);
    assert.equal(pool.totalCount - pool.idleCount, 0);

    await write("002_bad.sql", "NOT SQL;");
    await assert.rejects(runMigrations(pool, dir));
    assert.equal(pool.totalCount - pool.idleCount, 0);
  });

  it("reports the original error when the connection is lost", async () => {
    await write("001_lost.sql", "CREATE TABLE partial (id INT); SELECT pg_terminate_backend(pg_backend_pid());");

    await assert.rejects(
      runMigrations(pool, dir),
      // PostgreSQL's own message, or a socket reset if Windows drops the message first.
      /terminating connection|ECONNRESET|Connection terminated/
    );

    assert.deepEqual(await tables(), ["schema_migrations"]);
    assert.equal(pool.totalCount - pool.idleCount, 0);
  });
});
