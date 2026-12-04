/**
 * Apply a plan set through an injected API seam. No global browser access, so
 * the same code runs in the extension and in tests.
 */
export async function apply(planSet, api, groupOfTab) {
  const report = { created: [], joined: [], left: [], errors: [] };

  // Leave plans run first: a tab the browser dropped into the wrong group
  // should be loose before any grouping decision looks at the window again.
  for (const leave of planSet.leaves || []) {
    const pending = leave.tabIds.filter((id) => {
      const current = groupOfTab.has(id) ? groupOfTab.get(id) : -1;
      return current !== -1;
    });
    if (pending.length === 0) continue;
    try {
      await api.tabs.ungroup(pending);
      for (const id of pending) groupOfTab.set(id, -1);
      report.left.push({ tabIds: pending });
    } catch (error) {
      report.errors.push({
        key: leave.key,
        tabIds: pending,
        message: error && error.message ? error.message : String(error),
      });
    }
  }

  for (const plan of planSet.plans) {
    const pending = plan.tabIds.filter((id) => {
      if (plan.create) return true;
      const current = groupOfTab.has(id) ? groupOfTab.get(id) : -1;
      return current !== plan.targetGroupId;
    });
    if (pending.length === 0) continue;

    try {
      if (plan.create) {
        const groupId = await api.tabs.group({
          tabIds: pending,
          createProperties: { windowId: planSet.windowId },
        });
        await api.tabGroups.update(groupId, {
          title: plan.title,
          color: plan.color,
          collapsed: plan.collapsed,
        });
        for (const id of pending) groupOfTab.set(id, groupId);
        report.created.push({ groupId, title: plan.title, count: pending.length });
      } else {
        await api.tabs.group({ groupId: plan.targetGroupId, tabIds: pending });
        for (const id of pending) groupOfTab.set(id, plan.targetGroupId);
        report.joined.push({ groupId: plan.targetGroupId, count: pending.length });
      }
    } catch (error) {
      report.errors.push({
        key: plan.key,
        tabIds: pending,
        message: error && error.message ? error.message : String(error),
      });
    }
  }

  return report;
}
