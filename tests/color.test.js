import { describe, expect, it } from 'vitest';
import { GROUP_COLORS, colorFor, fnv1a, normalizeColor } from '../src/util/color.js';

describe('colors', () => {
  it('is stable per key', () => {
    expect(colorFor('github.com')).toBe(colorFor('github.com'));
    expect(fnv1a('github.com')).toBe(fnv1a('github.com'));
  });

  it('always returns a valid group color', () => {
    for (const key of ['a', 'example.com', 'x'.repeat(200)]) {
      expect(GROUP_COLORS).toContain(colorFor(key));
    }
  });

  it('falls back to grey for unknown colors', () => {
    expect(normalizeColor('teal')).toBe('grey');
    expect(normalizeColor('yellow')).toBe('yellow');
  });
});
