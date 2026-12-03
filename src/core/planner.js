import { hostnameFromUrl, matchesExcludedDomain, matchesExcludedPrefix, stripWww } from '../util/domain.js';
import { getStrategy } from '../strategies/registry.js';

/** Why a tab is not a candidate, or null when it is. */
export function candidacy(tab, settings, quarantine, mode) {
  if (typeof tab.id !== 'number') return 'invalid';
  if (tab.pinned && !settings.general.includePinned) return 'pinned';
  if (quarantine && quarantine.has(tab.id)) return 'quarantined';
  if (typeof tab.groupId === 'number' && tab.groupId !== -1) return 'already-grouped';
  const url = tab.url || tab.pendingUrl || '';
  const host = hostnameFromUrl(url);
  if (!host) return 'ungroupable';
  if (matchesExcludedDomain(host, settings.rules.excludedDomains)) return 'excluded';
  if (matchesExcludedDomain(stripWww(host), settings.rules.excludedDomains)) return 'excluded';
  if (matchesExcludedPrefix(url, settings.rules.excludedUrlPrefixes)) return 'excluded';
  return null;
}

function pickGroupToReuse(bucket, groups, membersByGroup, claimed) {
  let best = null;
  let bestScore = 0;
  for (const group of groups) {
    if (claimed.has(group.id)) continue;
    const members = membersByGroup.get(group.id);
    if (!members) continue;
    let score = 0;
    for (const id of bucket.tabIds) if (members.has(id)) score += 1;
    if (score > bestScore) {
      best = group;
      bestScore = score;
    }
  }
  if (best) {
    return { groupId: best.id, title: best.title || bucket.title, color: best.color || bucket.color };
  }
  const wanted = String(bucket.title || '').trim().toLowerCase();
  if (wanted) {
    for (const group of groups) {
      if (claimed.has(group.id)) continue;
      if (String(group.title || '').trim().toLowerCase() === wanted) {
        return { groupId: group.id, title: group.title, color: group.color };
      }
    }
  }
  return null;
}

/**
 * Build a plan for one window. Pure: no browser APIs touched.
 * @returns {{windowId:number, plans:Array, skipped:Record<string,number>, signature:string, candidateCount:number}}
 */
export function plan({ windowId, tabs, groups, settings, mode = 'manual', quarantine = new Set() }) {
  const skipped = {};
  const candidates = [];
  for (const tab of tabs) {
    const reason = candidacy(tab, settings, quarantine, mode);
    if (reason) skipped[reason] = (skipped[reason] || 0) + 1;
    else candidates.push(tab);
  }

  const membersByGroup = new Map();
  for (const tab of tabs) {
    if (typeof tab.groupId === 'number' && tab.groupId !== -1) {
      if (!membersByGroup.has(tab.groupId)) membersByGroup.set(tab.groupId, new Set());
      membersByGroup.get(tab.groupId).add(tab.id);
    }
  }

  const strategy = getStrategy(settings.grouping.strategyId);
  const buckets = strategy.buildBuckets(candidates, settings);
  const claimed = new Set();
  const plans = [];

  for (const bucket of buckets) {
    if (bucket.tabIds.length < settings.general.minGroupSize) {
      skipped['too-few'] = (skipped['too-few'] || 0) + bucket.tabIds.length;
      continue;
    }
    const reuse = pickGroupToReuse(bucket, groups, membersByGroup, claimed);
    plans.push({
      key: bucket.key,
      title: reuse ? reuse.title : bucket.title,
      color: reuse ? reuse.color : bucket.color,
      collapsed: Boolean(bucket.collapsed),
      tabIds: bucket.tabIds.slice(),
      targetGroupId: reuse ? reuse.groupId : -1,
      create: !reuse,
    });
    if (reuse) claimed.add(reuse.groupId);
  }

  const signature = plans
    .map((p) => [p.key, p.targetGroupId, p.tabIds.join('.')].join(':'))
    .sort()
    .join('|');

  return { windowId, plans, skipped, signature, candidateCount: candidates.length };
}

/** Human/message-friendly view of a plan set. */
export function summarize(planSet) {
  const creates = [];
  const joins = [];
  for (const p of planSet.plans) {
    if (p.create) creates.push({ title: p.title, color: p.color, count: p.tabIds.length });
    else joins.push({ title: p.title, groupId: p.targetGroupId, count: p.tabIds.length });
  }
  return {
    creates,
    joins,
    skipped: planSet.skipped,
    candidateCount: planSet.candidateCount,
    hasWork: creates.length > 0 || joins.length > 0,
  };
}
