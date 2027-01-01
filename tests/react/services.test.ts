import { describe, expect, it, vi } from 'vitest';
import { ApiError, errorMessage } from '../../src/services/api-error.ts';
import { createServices, parseStandIns } from '../../src/services/create-services.ts';
import { createHttpClient } from '../../src/services/http-client.ts';
import { createHttpAnalyses, createHttpAuth, createHttpProjects } from '../../src/services/http-services.ts';
import { formatNumber, formatOutcome } from '../../src/shared/format.ts';

const answer = (status: number, body: unknown) => vi.fn<typeof fetch>(async () => new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body), { status }));
const client = (fetchFn: typeof fetch, options = {}) => createHttpClient({ baseUrl: 'http://api', fetchFn, ...options });
const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('no error');
};

describe('requests', () => {
  it('sends the session cookie and JSON', async () => {
    const fetchFn = answer(201, { project: { id: '1', name: 'A', description: '', created_at: 'c', updated_at: 'u' } });
    const project = await createHttpProjects(client(fetchFn)).create({ name: 'A', description: '' });
    expect(project).toEqual({ id: '1', name: 'A', description: '', createdAt: 'c', updatedAt: 'u' });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('http://api/api/projects');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: '{"name":"A","description":""}' });
  });

  it('accepts an answer without content and encodes IDs', async () => {
    const fetchFn = answer(204, '');
    await createHttpProjects(client(fetchFn)).remove('a/b');
    expect(fetchFn.mock.calls[0]?.[0]).toBe('http://api/api/projects/a%2Fb');
    // Fastify refuses a request that names JSON but has no body.
    expect(fetchFn.mock.calls[0]?.[1]?.headers).toBeUndefined();
  });

  it('asks for an explanation with encoded values', async () => {
    const fetchFn = answer(200, { explanation: { text: 'x' } });
    await createHttpAnalyses(client(fetchFn)).explain('p', 'r', 'f', 'component:src/a b.ts');
    expect(fetchFn.mock.calls[0]?.[0]).toBe('http://api/api/projects/p/analyses/r/explanation?formulaKey=f&scopeId=component%3Asrc%2Fa+b.ts');
  });
});

describe('failed requests', () => {
  it('reports that the server cannot be reached', async () => {
    const error = await failure(client(vi.fn(async () => { throw new TypeError('Failed to fetch'); })).get('/x'));
    expect(error.kind).toBe('network');
  });

  it('stops waiting after the time limit', async () => {
    const hanging = vi.fn<typeof fetch>((_, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))));
    expect((await failure(client(hanging, { timeoutMs: 10 }).get('/x'))).kind).toBe('timeout');
  });

  it('does not turn a cancelled request into an error message', async () => {
    const controller = new AbortController();
    const hanging = vi.fn<typeof fetch>((_, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))));
    const promise = client(hanging).get('/x', { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.not.toBeInstanceOf(ApiError);
  });

  it('passes on messages for single fields, but hides details of server faults', async () => {
    const invalid = await failure(client(answer(400, { error: 'Invalid input', details: { name: ['Too long'], other: 'x' } })).post('/x'));
    expect([invalid.message, invalid.fields]).toEqual(['Invalid input', { name: 'Too long' }]);
    const fault = await failure(client(answer(500, { error: 'relation "users" does not exist' })).get('/x'));
    expect(fault.message).not.toContain('relation');
    expect((await failure(client(answer(502, '<html>Bad gateway</html>')).get('/x'))).status).toBe(502);
    expect((await failure(client(answer(429, { error: 'Rate limit' })).post('/x'))).message).toContain('wait a few minutes');
    expect(errorMessage(new TypeError('x is undefined'))).toBe('Something went wrong. Please try again.');
  });

  it('refuses an answer that has another shape', async () => {
    expect((await failure(createHttpProjects(client(answer(200, 'not json'))).list())).kind).toBe('invalid-response');
    expect((await failure(createHttpProjects(client(answer(200, {}))).list())).kind).toBe('invalid-response');
  });

  it('reports an ended session, but not a wrong password or a guest', async () => {
    const onUnauthorized = vi.fn();
    const refused = client(answer(401, { error: 'Unauthorized' }), { onUnauthorized });
    expect(await createHttpAuth(refused).currentUser()).toBeNull();
    await failure(createHttpAuth(refused).signIn({ email: 'a@b.co', password: 'x' }));
    expect(onUnauthorized).not.toHaveBeenCalled();
    await failure(createHttpProjects(refused).list());
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});

describe('example data', () => {
  it('is used only for the services that are named', async () => {
    expect((await createServices()).standIns).toEqual([]);
    expect((await createServices({ standIn: 'analyses, auth' })).standIns).toEqual(['auth', 'analyses']);
    expect(() => parseStandIns('analysis')).toThrow(/unknown service "analysis"/);
  });
});

describe('numbers', () => {
  it('rounds for display, but never shows a small value as zero', () => {
    expect(formatNumber(1234.567, 2)).toBe('1,234.57');
    expect(formatNumber(0, 2)).toBe('0');
    expect(formatNumber(0.001, 2)).toBe('< 0.01');
    expect(formatNumber(-0.2, 0)).toBe('> -1');
    expect(formatOutcome({ ok: true, value: 0 }, { decimals: 0, unit: 'points' })).toBe('0 points');
    expect(formatOutcome({ ok: false, reason: 'x', causeFormula: null }, { decimals: 0, unit: 'points' })).toBe('No value');
  });
});
