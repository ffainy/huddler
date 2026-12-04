import { plan } from './planner.js';
import { apply } from './applier.js';

/**
 * Read a snapshot, plan, apply if useful. The signature guard makes repeated
 * runs free: an unchanged window produces no writes at all.
 */
export async function reconcile({ windowId, api, settings, lastSignature = '', mode = 'manual', quarantine = new Set(), freshTabs = null }) {
  const tabs = await api.tabs.query({ windowId });
  const groups = await api.tabGroups.query({ windowId });
  const groupOfTab = new Map(tabs.map((t) => [t.id, typeof t.groupId === 'number' ? t.groupId : -1]));
  const planSet = plan({ windowId, tabs, groups, settings, mode, quarantine, freshTabs });

  const noWork = planSet.plans.length === 0 && (!planSet.leaves || planSet.leaves.length === 0);
  if (noWork || planSet.signature === lastSignature) {
    return { planSet, report: null, unchanged: true };
  }

  const report = await apply(planSet, api, groupOfTab);
  return { planSet, report, unchanged: false };
}
