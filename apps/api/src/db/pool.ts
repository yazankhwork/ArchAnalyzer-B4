import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { Pool } from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

if (!process.env.DATABASE_URL) {
  throw new Error("Missing DATABASE_URL in apps/api/.env");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  allowExitOnIdle: true,
});

// Without a listener, losing an idle connection (for example when PostgreSQL
// restarts) would crash the process. The pool replaces the connection itself.
pool.on("error", (error) => {
  console.error("Idle PostgreSQL connection lost:", error.message);
});
