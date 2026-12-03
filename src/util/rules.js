import { hostnameFromUrl, stripWww } from './domain.js';

/**
 * Match one tab against settings.rules.custom.
 *
 * A rule matches when every non-empty field in match matches:
 * - hosts: exact hostname or "*.suffix" wildcard
 * - urlPatterns: case-insensitive substring of the full URL
 * - titleKeywords: case-insensitive substring of the tab title
 *
 * Higher priority wins. Ties prefer the rule with more fields, then an exact
 * host over a wildcard, then the longest literal. Remaining ties use list order.
 */
export function matchCustomRule(tab, settings) {
  const rules = settings && settings.rules && settings.rules.custom;
  if (!tab || !Array.isArray(rules) || rules.length === 0) return null;
  const url = tab.url || tab.pendingUrl || '';
  const title = typeof tab.title === 'string' ? tab.title : '';
  const host = hostnameFromUrl(url);
  const stripWwwEnabled = Boolean(settings.grouping && settings.grouping.stripWww);
  let best = null;
  let bestScore = null;

  for (const rule of rules) {
    if (!rule || rule.enabled === false || !rule.match) continue;
    const hosts = Array.isArray(rule.match.hosts) ? rule.match.hosts : [];
    const patterns = Array.isArray(rule.match.urlPatterns) ? rule.match.urlPatterns : [];
    const keywords = Array.isArray(rule.match.titleKeywords) ? rule.match.titleKeywords : [];
    if (hosts.length === 0 && patterns.length === 0 && keywords.length === 0) continue;

    let hostMatch = null;
    if (hosts.length > 0) {
      hostMatch = matchHosts(host, hosts, stripWwwEnabled);
      if (!hostMatch) continue;
    }
    if (patterns.length > 0 && !matchesUrl(url, patterns)) continue;
    if (keywords.length > 0 && !matchesTitle(title, keywords)) continue;

    const fields = (hosts.length > 0 ? 1 : 0) + (patterns.length > 0 ? 1 : 0) + (keywords.length > 0 ? 1 : 0);
    const score = [
      Number(rule.priority) || 0,
      fields,
      hostMatch && hostMatch.exact ? 1 : 0,
      hostMatch ? hostMatch.specificity : 0,
      longestLiteral(patterns, keywords),
    ];
    if (!best || compareScore(score, bestScore) > 0) {
      best = rule;
      bestScore = score;
    }
  }
  return best;
}

function compareScore(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

function longestLiteral(patterns, keywords) {
  let longest = 0;
  for (const value of patterns) longest = Math.max(longest, String(value).length);
  for (const value of keywords) longest = Math.max(longest, String(value).length);
  return longest;
}

function normalizeHost(value, stripWwwEnabled) {
  let entry = String(value || '').trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
  if (!entry) return '';
  if (!entry.startsWith('*.') && stripWwwEnabled && entry.startsWith('www.')) entry = entry.slice(4);
  return entry;
}

function matchHosts(host, entries, stripWwwEnabled) {
  if (!host) return null;
  const raw = String(host).toLowerCase();
  const normalized = stripWwwEnabled ? stripWww(raw) : raw;
  const candidates = normalized === raw ? [raw] : [normalized, raw];
  let wildcard = 0;
  for (const value of entries) {
    const entry = normalizeHost(value, stripWwwEnabled);
    if (!entry) continue;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(2);
      if (suffix && candidates.some((candidate) => candidate.endsWith('.' + suffix))) {
        wildcard = Math.max(wildcard, entry.length);
      }
    } else if (entry === normalized) {
      return { exact: true, specificity: entry.length };
    }
  }
  return wildcard ? { exact: false, specificity: wildcard } : null;
}

function matchesUrl(url, patterns) {
  if (!url) return false;
  const haystack = url.toLowerCase();
  return patterns.some((value) => {
    const needle = String(value || '').trim().toLowerCase();
    return needle && haystack.includes(needle);
  });
}

function matchesTitle(title, keywords) {
  if (!title) return false;
  const haystack = title.toLowerCase();
  return keywords.some((value) => {
    const needle = String(value || '').trim().toLowerCase();
    return needle && haystack.includes(needle);
  });
}
