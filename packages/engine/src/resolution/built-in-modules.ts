/**
 * Modules that belong to Node.js. A fixed list, so that the result does not depend on the
 * version that runs the engine. Newer ones such as `node:test` exist only with `node:`.
 */
const BUILT_IN = new Set(
  ('assert assert/strict async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns dns/promises ' +
    'domain events fs fs/promises http http2 https inspector inspector/promises module net os path path/posix path/win32 perf_hooks ' +
    'process punycode querystring readline readline/promises repl stream stream/consumers stream/promises stream/web string_decoder sys ' +
    'timers timers/promises tls trace_events tty url util util/types v8 vm wasi worker_threads zlib').split(' '),
);

/** `fs` for `fs` and `node:fs`, or `null`. */
export function builtInName(specifier: string): string | null {
  if (/^node:./.test(specifier)) return specifier.slice('node:'.length);
  return BUILT_IN.has(specifier) ? specifier : null;
}
