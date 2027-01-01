import { ApiError } from './api-error.ts';

export const DEFAULT_TIMEOUT_MS = 15_000;

export interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal | undefined;
  /** False for requests where 401 does not mean that a session has ended, such as signing in. */
  reportExpiredSession?: boolean;
}

export interface HttpClient {
  get(path: string, options?: RequestOptions): Promise<unknown>;
  post(path: string, options?: RequestOptions): Promise<unknown>;
  patch(path: string, options?: RequestOptions): Promise<unknown>;
  delete(path: string, options?: RequestOptions): Promise<unknown>;
}

interface ClientOptions {
  baseUrl: string;
  onUnauthorized?: () => void;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `{ name: ["Too long", "..."] }` -> `{ name: "Too long" }` */
function fieldMessages(details: unknown): Record<string, string> {
  if (!isRecord(details)) return {};
  return Object.fromEntries(
    Object.entries(details).flatMap(([field, messages]) =>
      Array.isArray(messages) && typeof messages[0] === 'string' ? [[field, messages[0]]] : [],
    ),
  );
}

function httpError(status: number, body: unknown): ApiError {
  const serverText = isRecord(body) && typeof body.error === 'string' ? body.error : null;
  const fields = isRecord(body) ? fieldMessages(body.details) : {};
  let message = serverText ?? `The server refused the request (HTTP ${status}).`;
  if (status >= 500) message = 'The server has a problem at the moment. Please try again later.';
  if (status === 429) message = 'Too many attempts. Please wait a few minutes and try again.';
  if (status === 401 && serverText === 'Unauthorized') message = 'Please sign in again.';
  if (status === 404) message = 'This was not found on the server. It may have been deleted.';
  return new ApiError('http', message, { status, fields });
}

/** The only module that calls fetch for the new screens. The session cookie is sent with every request. */
export function createHttpClient({ baseUrl, onUnauthorized, timeoutMs = DEFAULT_TIMEOUT_MS, fetchFn = (...args) => fetch(...args) }: ClientOptions): HttpClient {
  async function request(method: string, path: string, { body, signal, reportExpiredSession = true }: RequestOptions = {}) {
    const timeout = AbortSignal.timeout(timeoutMs);
    let status: number;
    let ok: boolean;
    let text: string;
    try {
      const response = await fetchFn(`${baseUrl}${path}`, {
        method,
        credentials: 'include',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      ({ status, ok } = response);
      text = await response.text();
    } catch (error) {
      if (signal?.aborted) throw error; // the screen was left: nobody waits for an answer
      if (timeout.aborted) throw new ApiError('timeout', 'The server did not answer in time. Please try again.');
      throw new ApiError('network', 'The server cannot be reached. Check your connection and that the server is running.');
    }

    let data: unknown = null;
    if (text !== '') {
      try {
        data = JSON.parse(text);
      } catch {
        if (ok) throw new ApiError('invalid-response', 'The answer of the server could not be read.', { status });
      }
    }
    if (ok) return data;
    if (status === 401 && reportExpiredSession) onUnauthorized?.();
    throw httpError(status, data);
  }

  return {
    get: (path, options) => request('GET', path, options),
    post: (path, options) => request('POST', path, options),
    patch: (path, options) => request('PATCH', path, options),
    delete: (path, options) => request('DELETE', path, options),
  };
}

/** Takes `key` out of `{ key: ... }`, or reports an answer with another shape. */
export function unwrap<T>(data: unknown, key: string): T {
  if (!isRecord(data) || data[key] === undefined || data[key] === null) {
    throw new ApiError('invalid-response', 'The answer of the server could not be read.');
  }
  return data[key] as T;
}
