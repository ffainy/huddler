/**
 * Product invariants (PRODUCT.md §6), asserted after every apply in tests.
 * Plain Error so failures surface in any runner.
 */
export function snapshot(fake) {
  return {
    tabs: fake.tabs.map((t) => ({ id: t.id, groupId: t.groupId })),
    groupIds: new Set(fake.groups.map((g) => g.id)),
  };
}

export function assertInvariants(before, fake, planSet, calls, report) {
  const after = new Map(fake.tabs.map((t) => [t.id, t]));
  if (after.size !== before.tabs.length) throw new Error('I1: tab count changed');
  for (const t of before.tabs) {
    if (!after.has(t.id)) throw new Error('I1: tab ' + t.id + ' disappeared');
  }

  const leaveIds = new Set((planSet.leaves || []).flatMap((p) => p.tabIds));
  const planned = new Set([...planSet.plans.flatMap((p) => p.tabIds), ...leaveIds]);
  for (const t of before.tabs) {
    if (planned.has(t.id)) continue;
    if (after.get(t.id).groupId !== t.groupId) {
      throw new Error('I3: unplanned tab ' + t.id + ' changed group');
    }
  }

  for (const call of calls) {
    if (call.fn === 'update' && before.groupIds.has(call.groupId)) {
      throw new Error('I2: appearance of existing group ' + call.groupId + ' overwritten');
    }
    if (call.fn === 'ungroup' && !call.tabIds.every((id) => leaveIds.has(id))) {
      throw new Error('I1: ungroup called for a tab without a leave plan');
    }
  }

  const failed = Boolean(report && report.errors && report.errors.length);
  if (!failed) {
    for (const p of planSet.plans) {
      for (const id of p.tabIds) {
        const tab = after.get(id);
        if (tab && tab.groupId === -1) throw new Error('apply left planned tab ' + id + ' ungrouped');
      }
    }
  }
}
