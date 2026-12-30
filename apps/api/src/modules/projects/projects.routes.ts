import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { getSessionUser } from "../auth/session.js";

declare module "fastify" {
  interface FastifyRequest {
    /** The logged-in user. Set only on the project routes. */
    userId: string;
  }
}

const PROJECT_COLUMNS = "id, name, description, created_at, updated_at";

const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^\P{Cc}*$/u, "Name must not contain control characters");

// Line breaks are fine in a description, but PostgreSQL text cannot store NUL.
const descriptionSchema = z
  .string()
  .max(200)
  .refine((value) => !value.includes("\0"), "Description must not contain NUL characters");

const createSchema = z.object({
  name: nameSchema,
  description: descriptionSchema.default(""),
});

const updateSchema = z.object({
  name: nameSchema.optional(),
  description: descriptionSchema.optional(),
});

const idSchema = z.uuid();

interface ProjectParams {
  id: string;
}

function invalidInput(error: z.ZodError) {
  return { error: "Invalid input", details: z.flattenError(error).fieldErrors };
}

// One answer for a missing project, an invalid id and another user's project,
// so that nobody can find out which projects exist.
const NOT_FOUND = { error: "Not Found" };
const DUPLICATE_NAME = { error: "A project with this name already exists" };

function isDuplicateName(error: unknown) {
  return (error as { code?: string }).code === "23505";
}

export async function projectRoutes(app: FastifyInstance) {
  app.decorateRequest("userId", "");

  // Runs before every route in this file, and before the request body is read.
  app.addHook("onRequest", async (request, reply) => {
    const user = await getSessionUser(request);
    if (!user) {
      return reply.status(401).send({ error: "Unauthorized" });
    }
    request.userId = user.id;
  });

  app.post("/api/projects", async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(invalidInput(parsed.error));
    }

    const { name, description } = parsed.data;
    try {
      const result = await pool.query(
        `INSERT INTO projects (user_id, name, description)
         VALUES ($1, $2, $3)
         RETURNING ${PROJECT_COLUMNS}`,
        [request.userId, name, description]
      );
      return reply.status(201).send({ project: result.rows[0] });
    } catch (error) {
      if (isDuplicateName(error)) return reply.status(409).send(DUPLICATE_NAME);
      throw error;
    }
  });

  app.get("/api/projects", async (request, reply) => {
    const result = await pool.query(
      `SELECT ${PROJECT_COLUMNS} FROM projects
       WHERE user_id = $1
       ORDER BY updated_at DESC, id`,
      [request.userId]
    );
    return reply.send({ projects: result.rows });
  });

  app.get<{ Params: ProjectParams }>("/api/projects/:id", async (request, reply) => {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) return reply.status(404).send(NOT_FOUND);

    const result = await pool.query(
      `SELECT ${PROJECT_COLUMNS} FROM projects WHERE id = $1 AND user_id = $2`,
      [id.data, request.userId]
    );
    const project = result.rows[0];
    if (!project) return reply.status(404).send(NOT_FOUND);
    return reply.send({ project });
  });

  app.patch<{ Params: ProjectParams }>("/api/projects/:id", async (request, reply) => {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) return reply.status(404).send(NOT_FOUND);

    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(invalidInput(parsed.error));
    }
    const { name, description } = parsed.data;
    if (name === undefined && description === undefined) {
      return reply.status(400).send({ error: "Provide a name or a description to change" });
    }

    try {
      // COALESCE keeps the current value of a field that was not sent.
      const result = await pool.query(
        `UPDATE projects
         SET name = COALESCE($3, name),
             description = COALESCE($4, description),
             updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING ${PROJECT_COLUMNS}`,
        [id.data, request.userId, name, description]
      );
      const project = result.rows[0];
      if (!project) return reply.status(404).send(NOT_FOUND);
      return reply.send({ project });
    } catch (error) {
      if (isDuplicateName(error)) return reply.status(409).send(DUPLICATE_NAME);
      throw error;
    }
  });

  app.delete<{ Params: ProjectParams }>("/api/projects/:id", async (request, reply) => {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) return reply.status(404).send(NOT_FOUND);

    const result = await pool.query("DELETE FROM projects WHERE id = $1 AND user_id = $2", [
      id.data,
      request.userId,
    ]);
    if (result.rowCount === 0) return reply.status(404).send(NOT_FOUND);
    return reply.status(204).send();
  });
}
