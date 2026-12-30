// Import this before anything that loads src/db/pool.ts. It points DATABASE_URL
// at the test database, and dotenv never overrides a variable that is already set.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const TEST_DATABASE = "archanalyzer_test";
const testsDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(testsDir, "../.env"), quiet: true });

const source = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!source) {
  throw new Error(
    "Set TEST_DATABASE_URL, or DATABASE_URL in apps/api/.env, to run the tests."
  );
}

const url = new URL(source);
url.pathname = `/${TEST_DATABASE}`;
process.env.DATABASE_URL = url.href;
