import { useCallback, useEffect, useRef, useState } from 'react';

export type Resource<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'error'; data: null; error: unknown };

const LOADING = { status: 'loading', data: null, error: null } as const;

/**
 * Loads data for a screen.
 *
 * `key` names the data, for example `project:${id}`. When it changes, the data
 * is loaded again, and the old data is never shown under the new key. An answer
 * that arrives after the screen was left is ignored.
 */
export function useResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const request = `${attempt}|${key}`;
  const [answer, setAnswer] = useState<{ request: string; resource: Resource<T> } | null>(null);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    const controller = new AbortController();
    const finish = (resource: Resource<T>) => {
      if (!controller.signal.aborted) setAnswer({ request, resource });
    };
    loadRef.current(controller.signal).then(
      (data) => finish({ status: 'ready', data, error: null }),
      (error: unknown) => finish({ status: 'error', data: null, error }),
    );
    return () => controller.abort();
  }, [request]);

  const resource: Resource<T> = answer?.request === request ? answer.resource : LOADING;
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...resource, reload };
}
