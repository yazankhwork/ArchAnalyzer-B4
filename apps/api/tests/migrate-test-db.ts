import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../src/db/pool.js";
import { runMigrations } from "../src/db/run-migrations.js";

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../migrations"
);
const LOCK_ID = 20260001;

/**
 * Creates the tables in the test database. Test files run in parallel, so a
 * PostgreSQL advisory lock makes them take turns.
 */
export async function migrateTestDatabase() {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await runMigrations(pool, migrationsDir);
  } finally {
    // Closing the connection also releases the lock.
    client.release(true);
  }
}
