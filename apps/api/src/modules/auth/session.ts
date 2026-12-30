import crypto from "node:crypto";
import type { FastifyRequest } from "fastify";
import { pool } from "../../db/pool.js";

export const SESSION_COOKIE_NAME = "archanalyzer_session";

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Returns the logged-in user, or null when there is no valid session. */
export async function getSessionUser(request: FastifyRequest) {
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
