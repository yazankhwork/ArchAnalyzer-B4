// Rules for the new .ts and .tsx files. The HW1 files have their own rules in tests/legacy.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.tsx?$/.test(f) && !f.startsWith('legacy/'));
const read = (file: string) => readFileSync(join('src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const importsOf = (file: string) =>
  [...read(file).matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)].map(([, path]) => normalize(join(dirname(file), path as string)).replaceAll('\\', '/'));
const violations = (isWrong: (from: string, to: string) => boolean) =>
  files.flatMap((from) => importsOf(from).filter((to) => isWrong(from, to)).map((to) => `${from} -> ${to}`));
const feature = (file: string) => /^features\/([^/]+)/.exec(file)?.[1];

describe('source rules', () => {
  it('finds the files and their imports', () => {
    expect(files).toContain('app/app.tsx');
    expect(importsOf('app/app.tsx')).toContain('features/auth/index.ts');
  });

  it('a feature uses only itself, shared and services', () => {
    expect(violations((from, to) => feature(from) !== undefined && feature(to) !== feature(from) && !/^(shared|services)\//.test(to))).toEqual([]);
  });

  it('features take the server from useServices() and only types and errors from services', () => {
    expect(violations((from, to) => feature(from) !== undefined && to.startsWith('services/') && !/^services\/(types|api-error)\.ts$/.test(to))).toEqual([]);
  });

  it('the app opens features through their index', () => {
    expect(violations((from, to) => from.startsWith('app/') && feature(to) !== undefined && !to.endsWith('/index.ts'))).toEqual([]);
  });

  it('shared and services know nothing about features or the app', () => {
    expect(violations((from, to) => /^(shared|services)\//.test(from) && /^(features|app)\//.test(to))).toEqual([]);
  });

  it('only the host uses the old HW1 files', () => {
    expect(violations((from, to) => to.startsWith('legacy/') && !from.startsWith('app/legacy-'))).toEqual([]);
  });

  it('only the HTTP client calls fetch, and nothing inserts raw HTML', () => {
    expect(files.filter((f) => /\bfetch\(/.test(read(f)))).toEqual(['services/http-client.ts']);
    expect(files.filter((f) => /dangerouslySetInnerHTML|innerHTML/.test(read(f)))).toEqual([]);
  });

  it('colours come from the tokens in main.css, so both modes work', () => {
    const fixed = /(?:bg|text|border|ring|fill|stroke)-(?:white|black|(?:slate|gray|zinc|red|orange|amber|yellow|green|blue|indigo|purple|pink|cyan)-\d+)|#[0-9a-fA-F]{6}\b/;
    expect(files.filter((f) => fixed.test(read(f)))).toEqual([]);
  });
});
