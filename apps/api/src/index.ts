import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 4000);

async function start() {
  const app = await buildApp();

  try {
    await app.listen({ port, host: "0.0.0.0" });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();