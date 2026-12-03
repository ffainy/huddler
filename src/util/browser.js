/**
 * Thin facade over the WebExtension API. Chrome exposes callback style with
 * promises in MV3; Firefox exposes promises. Both are usable directly today,
 * so this module only centralises the global lookup.
 */
export const api = globalThis.browser ?? globalThis.chrome;

export function isAvailable() {
  return Boolean(api && api.tabs && api.tabGroups);
}
