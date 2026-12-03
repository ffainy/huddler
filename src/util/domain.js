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
