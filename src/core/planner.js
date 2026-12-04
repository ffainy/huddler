import { hostnameFromUrl, matchesExcludedDomain, matchesExcludedPrefix, stripWww } from '../util/domain.js';
import { BROWSER_PAGES_KEY, browserInternalPageKind } from '../util/internal.js';
import { getStrategy } from '../strategies/registry.js';

/** Why a tab is not a candidate, or null when it is. */
export function candidacy(tab, settings, quarantine, mode) {
  if (typeof tab.id !== 'number') return 'invalid';
  if (tab.pinned && !settings.general.includePinned) return 'pinned';
  if (tab.hidden) return 'hidden';
  if (typeof tab.splitViewId === 'number' && tab.splitViewId !== -1) return 'split-view';
  if (quarantine && quarantine.has(tab.id)) return 'quarantined';
  if (typeof tab.groupId === 'number' && tab.groupId !== -1) return 'already-grouped';
  const url = tab.url || tab.pendingUrl || '';
  const host = hostnameFromUrl(url);
  const internal = !host && settings.rules.browserPages && settings.rules.browserPages.enabled !== false
    ? browserInternalPageKind(url)
    : null;
  if (!host && !internal) return 'ungroupable';
  if (host) {
    if (matchesExcludedDomain(host, settings.rules.excludedDomains)) return 'excluded';
    if (matchesExcludedDomain(stripWww(host), settings.rules.excludedDomains)) return 'excluded';
  }
  if (matchesExcludedPrefix(url, settings.rules.excludedUrlPrefixes)) return 'excluded';
  return null;
}

function groupKeyMap(strategy, tabs, membersByGroup, settings) {
  const keys = new Map();
  for (const [groupId, memberIds] of membersByGroup) {
    const memberTabs = tabs.filter((t) => memberIds.has(t.id));
    const buckets = strategy.buildBuckets(memberTabs, settings);
    // Reuse only homogeneous groups: every recognisable member belongs to the
    // same site. A mixed group was probably arranged by hand (or is a Zen
    // folder), so we never pull new tabs into it.
    if (buckets.length === 1) keys.set(groupId, buckets[0].key);
  }
  return keys;
}

/**
 * A tab the browser dropped into a group a moment ago (for example a link
 * opened from a grouped tab) is not a user decision. If every other member of
 * that group belongs to one site and the new tab belongs to another, plan to
 * ungroup it. Only fresh tabs are considered, so tabs the user dragged into a
 * group by hand are never moved.
 */
function leavesForFreshTabs(strategy, tabs, membersByGroup, settings, freshTabs) {
  const leaves = [];
  if (!freshTabs || freshTabs.size === 0) return leaves;
  const byKey = new Map();
  for (const tab of tabs) {
    if (!freshTabs.has(tab.id)) continue;
    if (typeof tab.groupId !== 'number' || tab.groupId === -1) continue;
    const memberIds = membersByGroup.get(tab.groupId);
    if (!memberIds || memberIds.size < 2) continue;
    // Never pull a pinned/hidden/excluded/internal tab out of a group.
    if (candidacy({ ...tab, groupId: -1 }, settings, null, 'auto')) continue;
    const others = tabs.filter((entry) => entry.id !== tab.id && memberIds.has(entry.id));
    const otherBuckets = strategy.buildBuckets(others, settings);
    if (otherBuckets.length !== 1) continue;
    const ownBuckets = strategy.buildBuckets([tab], settings);
    if (ownBuckets.length !== 1) continue;
    if (ownBuckets[0].key === otherBuckets[0].key) continue;
    const key = tab.groupId + ':' + ownBuckets[0].key;
    if (!byKey.has(key)) byKey.set(key, { key: 'leave:' + key, tabIds: [], targetGroupId: -1, create: false });
    byKey.get(key).tabIds.push(tab.id);
  }
  return [...byKey.values()];
}

function pickGroupByKey(key, groups, groupKeys, claimed) {
  for (const group of groups) {
    if (claimed.has(group.id)) continue;
    if (groupKeys.get(group.id) === key) return group;
  }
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
  if (best) return best;
  // Title matching is only safe for an empty group. A non-empty group with the
  // same title but a different site would be a mixed/manual group, and joining
  // it would quietly change its membership.
  const wanted = String(bucket.title || '').trim().toLowerCase();
  if (wanted) {
    for (const group of groups) {
      if (claimed.has(group.id)) continue;
      const members = membersByGroup.get(group.id);
      if (members && members.size > 0) continue;
      if (String(group.title || '').trim().toLowerCase() === wanted) return group;
    }
  }
  return null;
}

/**
 * Build a plan for one window. Pure: no browser APIs touched.
 * @returns {{windowId:number, plans:Array, leaves:Array, skipped:Record<string,number>, signature:string, candidateCount:number}}
 */
export function plan({ windowId, tabs, groups, settings, mode = 'manual', quarantine = new Set(), freshTabs = null }) {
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
  const leaves = mode === 'auto'
    ? leavesForFreshTabs(strategy, tabs, membersByGroup, settings, freshTabs)
    : [];
  const buckets = strategy.buildBuckets(candidates, settings);
  const groupKeys = groupKeyMap(strategy, tabs, membersByGroup, settings);
  const claimed = new Set();
  const plans = [];

  for (const bucket of buckets) {
    const sameSiteGroup = pickGroupByKey(bucket.key, groups, groupKeys, claimed);
    const tooFew = bucket.tabIds.length < settings.general.minGroupSize;
    // A single browser-internal page (about:config and friends) may join an
    // existing browser-pages group in manual mode too: the group is the user's
    // own, and the built-in rule is what makes that page a candidate at all.
    const isBrowserPages = bucket.key === BROWSER_PAGES_KEY;
    const canJoinSingleton = Boolean(sameSiteGroup) && (mode === 'auto' || (mode === 'manual' && isBrowserPages));
    if (tooFew && !canJoinSingleton) {
      skipped['too-few'] = (skipped['too-few'] || 0) + bucket.tabIds.length;
      continue;
    }
    const reuse = sameSiteGroup || pickGroupToReuse(bucket, groups, membersByGroup, claimed);
    plans.push({
      key: bucket.key,
      title: reuse && reuse.title ? reuse.title : bucket.title,
      color: reuse && reuse.color ? reuse.color : bucket.color,
      collapsed: Boolean(bucket.collapsed),
      tabIds: bucket.tabIds.slice(),
      targetGroupId: reuse ? reuse.id : -1,
      create: !reuse,
    });
    if (reuse) claimed.add(reuse.id);
  }

  const signature = plans
    .map((p) => [p.key, p.targetGroupId, p.tabIds.join('.')].join(':'))
    .concat(leaves.map((p) => [p.key, p.targetGroupId, p.tabIds.join('.')].join(':')))
    .sort()
    .join('|');

  return { windowId, plans, leaves, skipped, signature, candidateCount: candidates.length };
}

/** Human/message-friendly view of a plan set. */
export function summarize(planSet) {
  const creates = [];
  const joins = [];
  const plans = [];
  for (const p of planSet.plans) {
    if (p.create) creates.push({ title: p.title, color: p.color, count: p.tabIds.length });
    else joins.push({ title: p.title, groupId: p.targetGroupId, count: p.tabIds.length });
    // The popup renders these; the aggregates above stay for messages/tests.
    plans.push({
      key: p.key,
      title: p.title,
      color: p.color,
      create: p.create,
      targetGroupId: p.targetGroupId,
      tabIds: p.tabIds.slice(),
    });
  }
  return {
    plans,
    creates,
    joins,
    leaves: (planSet.leaves || []).length,
    skipped: planSet.skipped,
    candidateCount: planSet.candidateCount,
    hasWork: creates.length > 0 || joins.length > 0,
  };
}
