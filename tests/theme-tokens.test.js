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
  const files = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
  const tokens = new Set(files.flatMap((file) => [...defined(read(file))]));

  it('defines the semantic tokens the UI depends on', () => {
    for (const token of [
      '--gs-settings-surface-page',
      '--gs-settings-surface-card',
      '--gs-settings-foreground',
      '--gs-settings-accent',
      '--gs-settings-danger',
      '--gs-settings-ring',
      '--bg-secondary',
      '--text-primary',
      '--text-muted',
      '--border-color',
      '--accent-color',
      '--accent-contrast',
      '--group-blue',
      '--group-orange',
    ]) {
      expect(tokens.has(token), token).toBe(true);
    }
  });

  it('only uses tokens that some stylesheet declares', () => {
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
  if (at === -1) throw new Error('missing block ' + needle);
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
  const dark = defined(block(foundation, '[data-dp-theme="dark"]'));
  const light = defined(block(foundation, '[data-dp-theme="light"]'));

  it('defines both themes with the same token set', () => {
    expect(dark.size).toBeGreaterThan(40);
    expect([...dark].sort()).toEqual([...light].sort());
  });

  it('keeps group colors in both themes', () => {
    for (const color of ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange']) {
      expect(dark.has('--group-' + color), color).toBe(true);
      expect(light.has('--group-' + color), color).toBe(true);
    }
  });
});
