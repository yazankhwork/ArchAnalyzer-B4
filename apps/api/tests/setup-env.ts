// Import this before anything that loads src/db/pool.ts. It points DATABASE_URL
// at the test database, and dotenv never overrides a variable that is already set.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const TEST_DATABASE = "archanalyzer_test";
const testsDir = path.dirname(fileURLToPath(import.meta.url));
// Read .env into a separate object so other development settings do not leak into the tests.
const fileEnv: Record<string, string> = {};
dotenv.config({ path: path.resolve(testsDir, "../.env"), processEnv: fileEnv, quiet: true });

// There is no fallback to DATABASE_URL: the tests write data, so the disposable
// database must always be named explicitly.
const testUrl = process.env.TEST_DATABASE_URL || fileEnv.TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error(
    "Set TEST_DATABASE_URL to a disposable database to run the tests. See apps/api/README.md."
  );
}
if (new URL(testUrl).pathname !== `/${TEST_DATABASE}`) {
  throw new Error(`TEST_DATABASE_URL must point to a database named "${TEST_DATABASE}".`);
}

process.env.DATABASE_URL = testUrl;
