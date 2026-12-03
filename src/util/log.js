/** Minimal logger. Silent unless HUDDLER_DEBUG is set on the global. */
export const debug = Boolean(globalThis.HUDDLER_DEBUG);

export function log(...args) {
  if (debug) console.debug('[huddler]', ...args);
}

export function warn(...args) {
  console.warn('[huddler]', ...args);
}
