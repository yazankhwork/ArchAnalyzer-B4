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
