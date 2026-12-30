import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { loadAppConfig, type AppConfig } from "./config.js";
import { pool } from "./db/pool.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { projectRoutes } from "./modules/projects/projects.routes.js";

export async function buildApp(config: AppConfig = loadAppConfig()) {
  const app = Fastify({ logger: true, trustProxy: config.trustProxy });

  // Set these before registering routes: a plugin such as authRoutes keeps the
  // error handler that was in place when it was registered.
  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ error: "Not Found" });
  });

  app.setErrorHandler((error, request, reply) => {
    const err = error as { statusCode?: number; message?: string };
    const statusCode = typeof err.statusCode === "number" ? err.statusCode : 500;

    // Client mistakes (4xx) are expected, so only server faults are logged as errors.
    if (statusCode >= 500) request.log.error(error);
    else request.log.info(error);

    reply.status(statusCode).send({
      error: statusCode >= 500 ? "Internal Server Error" : (err.message ?? "Request failed"),
    });
  });

  await app.register(cors, {
    origin: config.corsOrigins,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE"],
  });

  await app.register(cookie);

  const healthHandler = async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      await pool.query("SELECT 1");
      return {
        ok: true,
        service: "archanalyzer-api",
        db: "connected",
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      app.log.error(error);
      return reply.status(503).send({
        ok: false,
        service: "archanalyzer-api",
        db: "disconnected",
      });
    }
  };

  app.get("/api/health", healthHandler);
  app.get("/health", healthHandler);

  await app.register(authRoutes, { cookieSecure: config.cookieSecure });
  await app.register(projectRoutes);

  return app;
}
