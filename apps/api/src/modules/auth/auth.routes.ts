import crypto from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import rateLimit from "@fastify/rate-limit";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { pool } from "../../db/pool.js";

const SESSION_COOKIE_NAME = "archanalyzer_session";
const SESSION_TTL_DAYS = 7;
const BCRYPT_ROUNDS = 10;
const BCRYPT_MAX_BYTES = 72;

// Attempts allowed per client IP address. Every request counts, including valid ones.
const LOGIN_RATE_LIMIT = { max: 10, timeWindow: "5 minutes" };
const REGISTER_RATE_LIMIT = { max: 10, timeWindow: "15 minutes" };

// Compared against when the email is unknown, so that login takes about the
// same time whether or not the account exists.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(16).toString("hex"),
  BCRYPT_ROUNDS
);

const emailSchema = z.string().trim().max(254).email();

// bcrypt ignores everything after 72 bytes. The limit is in bytes, not
// characters: a Hebrew letter takes 2 bytes in UTF-8 and most emoji take 4.
const passwordSchema = z
  .string()
  .refine((value) => Buffer.byteLength(value, "utf8") <= BCRYPT_MAX_BYTES, {
    message: `Password must be at most ${BCRYPT_MAX_BYTES} bytes in UTF-8`,
  });

const registerSchema = z.object({
  email: emailSchema,
  name: z
    .string()
    .trim()
    .min(2)
    .max(100)
    // PostgreSQL text cannot store NUL, and no name needs control characters.
    .regex(/^\P{Cc}*$/u, "Name must not contain control characters"),
  password: passwordSchema.min(6),
});

const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema.min(1),
});

interface AuthRoutesOptions {
  cookieSecure: boolean;
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  // Expired sessions are already rejected. Remove them so they do not pile up.
  await pool.query("DELETE FROM sessions WHERE user_id = $1 AND expires_at <= NOW()", [
    userId,
  ]);
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [tokenHash, userId, expiresAt]
  );

  return { token, expiresAt };
}

async function getSessionUser(request: FastifyRequest) {
  const token = request.cookies?.[SESSION_COOKIE_NAME];
  if (!token) return null;

  const tokenHash = hashToken(token);
  const result = await pool.query(
    `SELECT u.id, u.email, u.name, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [tokenHash]
  );

  return result.rows[0] ?? null;
}

export async function authRoutes(app: FastifyInstance, options: AuthRoutesOptions) {
  // Used both to set and to clear the cookie, so that the attributes always match.
  const cookieOptions = {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: options.cookieSecure,
  } as const;

  async function startSession(userId: string, reply: FastifyReply) {
    const { token, expiresAt } = await createSession(userId);
    reply.setCookie(SESSION_COOKIE_NAME, token, { ...cookieOptions, expires: expiresAt });
  }

  // Only the routes that set config.rateLimit are limited.
  await app.register(rateLimit, { global: false });

  app.post("/api/auth/register", { config: { rateLimit: REGISTER_RATE_LIMIT } }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "Invalid input",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const email = parsed.data.email.toLowerCase();
    const { name, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    try {
      const result = await pool.query(
        `INSERT INTO users (email, name, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, email, name, created_at`,
        [email, name, passwordHash]
      );

      const user = result.rows[0];
      await startSession(user.id, reply);

      return reply.status(201).send({ user });
    } catch (error) {
      const pgErr = error as { code?: string };
      if (pgErr.code === "23505") {
        return reply.status(409).send({ error: "Email is already registered" });
      }
      throw error;
    }
  });

  app.post("/api/auth/login", { config: { rateLimit: LOGIN_RATE_LIMIT } }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid email or password format" });
    }

    const email = parsed.data.email.toLowerCase();
    const { password } = parsed.data;

    const result = await pool.query(
      "SELECT id, email, name, password_hash, created_at FROM users WHERE email = $1",
      [email]
    );

    const user = result.rows[0];
    const isValid = await bcrypt.compare(
      password,
      user?.password_hash ?? DUMMY_PASSWORD_HASH
    );
    if (!user || !isValid) {
      return reply.status(401).send({ error: "Invalid email or password" });
    }

    await startSession(user.id, reply);

    return reply.send({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        created_at: user.created_at,
      },
    });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies?.[SESSION_COOKIE_NAME];
    if (token) {
      await pool.query("DELETE FROM sessions WHERE token_hash = $1", [
        hashToken(token),
      ]);
    }

    reply.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
    return reply.send({ ok: true });
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = await getSessionUser(request);
    if (!user) {
      return reply.status(401).send({ error: "Unauthorized" });
    }
    return reply.send({ user });
  });
}
