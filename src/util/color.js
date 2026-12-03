/**
 * Deterministic group colors. No browser API — pure.
 */
export const GROUP_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

export function fnv1a(input) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function colorFor(key) {
  return GROUP_COLORS[fnv1a(String(key)) % GROUP_COLORS.length];
}

export function normalizeColor(value) {
  return GROUP_COLORS.includes(value) ? value : 'grey';
}
