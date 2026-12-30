import { buildApp } from "./app.js";
import { parsePort, resolveHost } from "./config.js";
import { pool } from "./db/pool.js";

async function start() {
  // Importing the app loads apps/api/.env, so PORT and HOST can be set there.
  const port = parsePort(process.env.PORT);
  const host = resolveHost(process.env.HOST);
  const app = await buildApp();

  try {
    await app.listen({ port, host });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      throw new Error(
        `Port ${port} is already in use on ${host}. Stop the other process or set a different PORT.`
      );
    }
    throw error;
  }

  // Finish open requests and close the database connections before exiting.
  const shutdown = async () => {
    await app.close();
    await pool.end();
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      shutdown().catch((error: unknown) => {
        app.log.error(error);
        process.exit(1);
      });
    });
  }
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Could not start the API: ${message}`);
  process.exit(1);
});
