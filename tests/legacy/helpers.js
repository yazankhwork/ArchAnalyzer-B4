// Test helpers: read the real fixture files, an in-memory Storage, and a
// fetch stand-in that serves public/data from disk.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = fileURLToPath(new URL('../../public/data/', import.meta.url));

export function readFixture(file) {
  return JSON.parse(readFileSync(`${DATA_DIR}${file}`, 'utf8'));
}

/** The same shape loadFixtures() returns. */
export function readFixtures() {
  return {
    projects: readFixture('projects.json').projects,
    architectures: readFixture('architectures.json').architectures,
    datasets: readFixture('demo-analysis.json').datasets,
  };
}

export function sampleArchitecture(type = 'implemented') {
  return readFixtures().architectures.find((a) => a.id === `arch-online-store-${type}`);
}

export const onlineStoreDataset = () => readFixtures().datasets['online-store'];

/** fetch() stand-in serving files from public/data; `overrides` maps file -> response or Error. */
export function diskFetch(overrides = {}) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const file = url.split('/').pop();
    if (file in overrides) {
      if (overrides[file] instanceof Error) throw overrides[file];
      return overrides[file];
    }
    try {
      const text = readFileSync(`${DATA_DIR}${file}`, 'utf8');
      return { ok: true, status: 200, text: async () => text };
    } catch {
      return { ok: false, status: 404, text: async () => 'Not found' };
    }
  };
  fn.calls = calls;
  return fn;
}

export const response = (text, status = 200) => ({ ok: status >= 200 && status < 300, status, text: async () => text });

/** Minimal Storage implementation. clear() throws: the app must never call it. */
export function memoryStorage(initial = {}, { failWrites = false } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem(key, value) {
      if (failWrites) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem: (key) => map.delete(key),
    clear() {
      throw new Error('clear() must never be called');
    },
  };
}

/**
 * Storage that can be made to fail during a test:
 * control.failing refuses writes, control.refuseRemoval refuses removals.
 */
export function switchableStorage() {
  const backend = memoryStorage();
  const { setItem, removeItem } = backend;
  const control = { failing: false, refuseRemoval: false };
  backend.setItem = (key, value) => {
    if (control.failing) throw new Error('QuotaExceededError');
    setItem(key, value);
  };
  backend.removeItem = (key) => {
    if (control.refuseRemoval) throw new Error('SecurityError');
    removeItem(key);
  };
  return { backend, control };
}

/** Test-only structural counts, used to check that the predefined values match the graphs. */
export function countDependencies(architecture) {
  const groupOf = Object.fromEntries(architecture.components.map((c) => [c.id, c.groupId]));
  const internal = architecture.dependencies.filter((d) => groupOf[d.sourceId] === groupOf[d.targetId]);
  return {
    total: architecture.dependencies.length,
    internal: internal.length,
    external: architecture.dependencies.length - internal.length,
    externalIds: architecture.dependencies.filter((d) => groupOf[d.sourceId] !== groupOf[d.targetId]).map((d) => d.id).sort(),
    perGroup: Object.fromEntries(
      architecture.groups.map((g) => {
        const members = architecture.components.filter((c) => c.groupId === g.id).map((c) => c.id);
        const touches = architecture.dependencies.filter((d) => members.includes(d.sourceId) || members.includes(d.targetId));
        const inside = touches.filter((d) => members.includes(d.sourceId) && members.includes(d.targetId));
        return [g.id, { components: members.length, internal: inside.length, external: touches.length - inside.length }];
      }),
    ),
  };
}
