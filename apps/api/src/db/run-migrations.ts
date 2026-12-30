import fs from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";

/** Applies every .sql file that has not been applied yet, in filename order. */
export async function runMigrations(pool: Pool, migrationsDir: string) {
  // BEGIN, the migration and COMMIT must reach the same connection.
  // pool.query() may use a different one each time, so hold a single client.
  const client = await pool.connect();
  let connectionError: Error | undefined;
  // A client in use reports a lost connection as an "error" event, which would
  // crash the process if nothing listened for it.
  const onConnectionError = (error: Error) => {
    connectionError = error;
  };
  client.on("error", onConnectionError);

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = (await fs.readdir(migrationsDir))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const alreadyApplied = await client.query(
        "SELECT 1 FROM schema_migrations WHERE filename = $1",
        [file]
      );
      if (alreadyApplied.rows.length > 0) {
        console.log(`Skipped (already applied): ${file}`);
        continue;
      }

      const sql = await fs.readFile(path.join(migrationsDir, file), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (error) {
        // If ROLLBACK also fails the connection is unusable. Remember that, but
        // still report the original error. PostgreSQL rolls back on disconnect.
        await client.query("ROLLBACK").catch(onConnectionError);
        throw error;
      }
      console.log(`Applied: ${file}`);
    }
  } finally {
    client.off("error", onConnectionError);
    // Passing an error makes the pool discard the client instead of reusing it.
    client.release(connectionError);
  }
}
