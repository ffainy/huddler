import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const load = (lang) => JSON.parse(readFileSync(path.join(root, 'src', '_locales', lang, 'messages.json'), 'utf8'));

const en = load('en');
const zh = load('zh_CN');

describe('locales', () => {
  it('have the same key set', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
  });

  it('use Chrome-valid message names', () => {
    // Chrome rejects any message key outside [A-Za-z0-9_] at load time.
    for (const [lang, messages] of [['en', en], ['zh_CN', zh]]) {
      for (const key of Object.keys(messages)) expect(key, lang).toMatch(/^[A-Za-z0-9_]+$/);
    }
  });

  it('use the same placeholders per key', () => {
    const placeholders = (entry) => Array.from(String(entry.message).matchAll(/\{([a-z0-9]+)\}/g), (m) => m[1]).sort();
    for (const key of Object.keys(en)) {
      expect(placeholders(zh[key]), key).toEqual(placeholders(en[key]));
    }
  });
});
