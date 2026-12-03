/**
 * Domain helpers. Pure functions only — no browser API in core.
 */

/** Built-in multi-label suffixes. Not the Public Suffix List (ADR-006). */
const MULTI_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn',
  'com.au', 'net.au', 'org.au',
  'co.jp', 'ne.jp', 'or.jp',
  'com.br', 'com.mx', 'co.nz', 'co.za', 'co.in',
]);

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;

export function hostnameFromUrl(url) {
  if (!url) return undefined;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
  const host = parsed.hostname.toLowerCase();
  return host || undefined;
}

export function stripWww(host) {
  return host.startsWith('www.') ? host.slice(4) : host;
}

export function isIpLiteral(host) {
  return IPV4.test(host) || host.includes(':');
}

export function registrableDomain(host) {
  if (isIpLiteral(host)) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_SUFFIXES.has(lastTwo)) return parts.slice(-3).join('.');
  return lastTwo;
}

/**
 * Normalised bucket key for a tab URL.
 * @param {string} url
 * @param {object} settings
 * @returns {string|undefined} undefined means "not groupable"
 */
export function domainKey(url, settings) {
  const grouping = settings.grouping;
  let host = hostnameFromUrl(url);
  if (!host) return undefined;
  host = grouping.stripWww ? stripWww(host) : host;
  if (host === 'localhost' || host.endsWith('.localhost')) return 'localhost';
  if (isIpLiteral(host)) return host;
  return grouping.normalization === 'hostname' ? host : registrableDomain(host);
}

/** Match host against excludedDomains entries ("*.suffix" or exact). */
export function matchesExcludedDomain(host, entries) {
  if (!host || !Array.isArray(entries)) return false;
  for (const raw of entries) {
    const entry = String(raw || '').trim().toLowerCase();
    if (!entry) continue;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(2);
      if (host.endsWith('.' + suffix)) return true;
    } else if (host === entry) {
      return true;
    }
  }
  return false;
}

export function matchesExcludedPrefix(url, prefixes) {
  if (!url || !Array.isArray(prefixes)) return false;
  return prefixes.some((p) => p && url.startsWith(p));
}

function normalizeRuleEntry(value, stripWwwEnabled) {
  let entry = String(value || '').trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
  if (!entry) return '';
  if (!entry.startsWith('*.') && stripWwwEnabled && entry.startsWith('www.')) entry = entry.slice(4);
  return entry;
}

/**
 * Match a host against settings.rules.domainGroups.
 * Exact entries beat wildcards globally. Wildcards only match subdomains
 * ("*.example.com" does not match "example.com"); the longest suffix wins.
 * Ties follow the user's rule order.
 */
export function matchDomainGroup(host, settings) {
  if (!host || !settings || !settings.rules) return null;
  const groups = settings.rules.domainGroups;
  if (!Array.isArray(groups) || groups.length === 0) return null;
  const stripWwwEnabled = Boolean(settings.grouping && settings.grouping.stripWww);
  const rawHost = String(host).toLowerCase();
  const normalizedHost = stripWwwEnabled ? stripWww(rawHost) : rawHost;
  // A wildcard should still see "www." even when stripWww folds it away,
  // otherwise "*.example.com" would miss "www.example.com".
  const wildcardHosts = normalizedHost === rawHost ? [rawHost] : [normalizedHost, rawHost];
  let wildcard = null;
  let wildcardLength = -1;
  for (const group of groups) {
    if (!group || group.enabled === false || !Array.isArray(group.domains)) continue;
    for (const raw of group.domains) {
      const entry = normalizeRuleEntry(raw, stripWwwEnabled);
      if (!entry) continue;
      if (entry.startsWith('*.')) {
        const suffix = entry.slice(2);
        if (!suffix) continue;
        if (wildcardHosts.some((value) => value.endsWith('.' + suffix)) && suffix.length > wildcardLength) {
          wildcard = group;
          wildcardLength = suffix.length;
        }
      } else if (entry === normalizedHost) {
        return group;
      }
    }
  }
  return wildcard;
}
