/**
 * Feature detection. Firefox lacks some APIs depending on version; the UI
 * reports what is missing instead of failing silently.
 */
export function detectCapabilities(api) {
  return {
    group: typeof api?.tabs?.group === 'function',
    ungroup: typeof api?.tabs?.ungroup === 'function',
    queryGroups: typeof api?.tabGroups?.query === 'function',
    updateGroup: typeof api?.tabGroups?.update === 'function',
  };
}

export function unsupportedReason(caps) {
  if (!caps.group) return 'grouping-unsupported';
  if (!caps.queryGroups) return 'groups-unsupported';
  return null;
}
