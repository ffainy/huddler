/**
 * Dissolve groups that are left with a single tab. Pure browser-API seam, so
 * the controller and tests use the same behaviour.
 */
export async function dissolveSingletonGroups({ windowId, api }) {
  const report = { ungrouped: [], errors: [], unsupported: false };
  if (typeof api?.tabs?.ungroup !== 'function') {
    report.unsupported = true;
    return report;
  }

  const tabs = await api.tabs.query({ windowId });
  const membersByGroup = new Map();
  for (const tab of tabs) {
    if (typeof tab.id !== 'number') continue;
    if (tab.incognito) continue;
    if (typeof tab.groupId !== 'number' || tab.groupId === -1) continue;
    if (!membersByGroup.has(tab.groupId)) membersByGroup.set(tab.groupId, []);
    membersByGroup.get(tab.groupId).push(tab.id);
  }

  for (const [groupId, tabIds] of membersByGroup) {
    if (tabIds.length !== 1) continue;
    try {
      await api.tabs.ungroup(tabIds);
      report.ungrouped.push({ groupId, tabIds });
    } catch (error) {
      report.errors.push({
        groupId,
        tabIds,
        message: error && error.message ? error.message : String(error),
      });
    }
  }
  return report;
}
