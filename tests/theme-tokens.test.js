import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const cssDir = path.join(root, 'src', 'css');
const read = (name) => readFileSync(path.join(cssDir, name), 'utf8');

const defined = (css) => new Set(Array.from(css.matchAll(/(--[a-z0-9-]+)\s*:/g), (m) => m[1]));
const used = (css) => new Set(Array.from(css.matchAll(/var\((--[a-z0-9-]+)/g), (m) => m[1]));

describe('theme tokens', () => {
  const foundation = read('foundation.css');
  const tokens = defined(foundation);
  const files = readdirSync(cssDir).filter((name) => name.endsWith('.css') && name !== 'foundation.css');

  it('defines the core semantic tokens', () => {
    for (const token of ['--bg', '--surface-card', '--border', '--text', '--text-dim', '--accent', '--support', '--danger', '--ring']) {
      expect(tokens.has(token), token).toBe(true);
    }
  });

  it('only uses tokens that foundation declares', () => {
    const missing = [];
    for (const file of files) {
      for (const token of used(read(file))) {
        if (!tokens.has(token)) missing.push(file + ':' + token);
      }
    }
    expect(missing).toEqual([]);
  });
});

function block(css, needle) {
  const at = css.indexOf(needle);
  const open = css.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error('unbalanced block for ' + needle);
}

describe('theme parity', () => {
  const foundation = read('foundation.css');
  it('keeps the media-query and explicit dark blocks in sync', () => {
    const media = defined(block(foundation, '@media (prefers-color-scheme: dark)'));
    const explicit = defined(block(foundation, ":root[data-theme='dark']"));
    expect([...explicit].sort()).toEqual([...media].sort());
  });

  it('keeps the media-query and explicit light blocks in sync', () => {
    const media = defined(block(foundation, '@media (prefers-color-scheme: light)'));
    const explicit = defined(block(foundation, ":root[data-theme='light']"));
    expect([...explicit].sort()).toEqual([...media].sort());
  });
});

