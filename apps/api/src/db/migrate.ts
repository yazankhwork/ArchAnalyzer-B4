// Command-line entry point: `npm run migrate`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";
import { runMigrations } from "./run-migrations.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "../../migrations");

runMigrations(pool, migrationsDir)
  .then(() => {
    console.log("All migrations completed.");
  })
  .catch((error) => {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
