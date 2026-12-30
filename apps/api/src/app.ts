import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { pool } from "./db/pool.js";
import { authRoutes } from "./modules/auth/auth.routes.js";

export async function buildApp() {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: true,
    credentials: true,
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

  await app.register(authRoutes);

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ error: "Not Found" });
  });

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);
    const err = error as { statusCode?: number; message?: string };
    const statusCode = typeof err.statusCode === "number" ? err.statusCode : 500;

    reply.status(statusCode).send({
      error: statusCode >= 500 ? "Internal Server Error" : (err.message ?? "Request failed"),
    });
  });

  return app;
}