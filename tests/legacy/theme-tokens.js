// Test helper: the colour tokens of both modes, read from main.css, and the
// WCAG 2.x contrast calculation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const CSS_TEXT = readFileSync(new URL('../../src/styles/main.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');

const LIGHT_BLOCK = /@theme\s*\{([^}]*)\}/;
const DARK_BLOCK = /:root\[data-theme="dark"\]\s*\{([^}]*)\}/;

function readBlock(pattern) {
  const body = pattern.exec(CSS_TEXT)?.[1] ?? assert.fail(`main.css has no block ${pattern}`);
  return Object.fromEntries([...body.matchAll(/--color-([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** { light: { app: '#...' }, dark: { ... } }; names without "--color-". */
export const TOKENS = { light: readBlock(LIGHT_BLOCK), dark: readBlock(DARK_BLOCK) };

/** main.css without the two token blocks: no colour belongs there. */
export const CSS_OUTSIDE_TOKENS = CSS_TEXT.replace(LIGHT_BLOCK, ' ').replace(DARK_BLOCK, ' ');

function parseHex(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `"${hex}" is a six-digit hex colour`);
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The colour of "token", or of a tint on a surface: "token/10 on token".
 * @returns {number[]} red, green, blue
 */
export function colorOf(spec, tokens) {
  const [, name, percent, under] = /^([\w-]+)(?:\/(\d+) on ([\w-]+))?$/.exec(spec) ?? assert.fail(`unreadable colour ${spec}`);
  const top = parseHex(tokens[name] ?? assert.fail(`unknown token ${name}`));
  if (!percent) return top;
  const bottom = colorOf(under, tokens);
  const alpha = Number(percent) / 100;
  return top.map((value, i) => value * alpha + bottom[i] * (1 - alpha));
}

export function contrast(one, two, tokens) {
  const [light, dark] = [one, two].map((spec) => luminance(colorOf(spec, tokens))).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
