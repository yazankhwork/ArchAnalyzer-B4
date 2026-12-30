const DEFAULT_PORT = 4000;
const DEFAULT_HOST = "127.0.0.1";

export function parsePort(value: string | undefined): number {
  if (value === undefined) return DEFAULT_PORT;

  const port = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!(port >= 1 && port <= 65535)) {
    throw new Error(
      `Invalid PORT "${value}": expected a whole number between 1 and 65535.`
    );
  }
  return port;
}

export function resolveHost(value: string | undefined): string {
  return value?.trim() || DEFAULT_HOST;
}

const DEFAULT_CORS_ORIGINS = ["http://localhost:5173"];

/** Reads a comma-separated list of exact origins, such as "https://app.example.com". */
export function parseCorsOrigins(value: string | undefined): string[] {
  if (!value?.trim()) return DEFAULT_CORS_ORIGINS;

  return value.split(",").map((entry) => {
    const origin = entry.trim();
    const url = URL.canParse(origin) ? new URL(origin) : null;
    // Browsers send only scheme, host and port, so a path or trailing slash never matches.
    if (!url || !/^https?:$/.test(url.protocol) || url.origin !== origin) {
      throw new Error(
        `Invalid CORS_ORIGINS entry "${origin}": expected an exact origin such as https://app.example.com.`
      );
    }
    return origin;
  });
}

/** Secure cookies are on in production unless COOKIE_SECURE says otherwise. */
export function parseCookieSecure(
  value: string | undefined,
  nodeEnv: string | undefined
): boolean {
  if (!value?.trim()) return nodeEnv === "production";
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Invalid COOKIE_SECURE "${value}": expected true or false.`);
}

export interface AppConfig {
  corsOrigins: string[];
  cookieSecure: boolean;
  /** Addresses of trusted reverse proxies. false ignores X-Forwarded-For. */
  trustProxy: string | false;
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    corsOrigins: parseCorsOrigins(env.CORS_ORIGINS),
    cookieSecure: parseCookieSecure(env.COOKIE_SECURE, env.NODE_ENV),
    trustProxy: env.TRUST_PROXY?.trim() || false,
  };
}
