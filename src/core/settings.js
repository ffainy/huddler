import { GROUP_COLORS } from '../util/color.js';

/**
 * Settings schema v1. Pure: no storage access here (see background/controller.js).
 */
export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS = {
  schemaVersion: 1,
  general: {
    autoGroup: false,
    scope: 'window',
    includePinned: false,
    minGroupSize: 2,
    dissolveSingletons: false,
    debounceMs: 400,
    triggers: { created: true, updated: true, moved: true, activated: false },
  },
  grouping: {
    strategyId: 'domain',
    normalization: 'registrableDomain',
    stripWww: true,
    colorMode: 'deterministic',
    fixedColor: 'blue',
    collapseNewGroups: false,
    sortMode: 'none',
  },
  rules: {
    browserPages: { enabled: true },
    excludedDomains: [],
    excludedUrlPrefixes: [],
    domainGroups: [],
    custom: [],
  },
  appearance: { theme: 'system', language: 'auto' },
  meta: { installedAt: 0, lastMigration: 1, uiLanguage: '' },
};

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function mergeKnown(defaults, source) {
  const out = Array.isArray(defaults) ? [] : {};
  if (Array.isArray(defaults)) {
    if (Array.isArray(source)) return source.slice();
  }
  for (const key of Object.keys(defaults)) {
    const def = defaults[key];
    const value = isObject(source) ? source[key] : undefined;
    if (isObject(def)) out[key] = mergeKnown(def, value);
    else out[key] = value === undefined ? def : value;
  }
  return out;
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function stringArray(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()) : [];
}

function normalizeDomainEntry(value) {
  return String(value || '').trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
}

function normalizeDomainGroups(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const raw = value[index];
    if (!isObject(raw)) continue;
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const domains = [...new Set(stringArray(raw.domains).map(normalizeDomainEntry).filter(Boolean))];
    if (!title || domains.length === 0) continue;
    const base = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : 'dg_' + index;
    let id = base;
    let suffix = 2;
    while (seen.has(id)) {
      id = base + '_' + suffix;
      suffix += 1;
    }
    seen.add(id);
    const color = typeof raw.color === 'string' && GROUP_COLORS.includes(raw.color) ? raw.color : null;
    out.push({ id, title, domains, color, enabled: raw.enabled !== false });
  }
  return out;
}

function normalizeCustomRules(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const raw = value[index];
    if (!isObject(raw)) continue;
    const name = typeof raw.name === 'string' ? raw.name.trim() : (typeof raw.title === 'string' ? raw.title.trim() : '');
    if (!name) continue;
    const match = isObject(raw.match) ? raw.match : {};
    const hosts = [...new Set(stringArray(match.hosts).map(normalizeDomainEntry).filter(Boolean))];
    const urlPatterns = [...new Set(stringArray(match.urlPatterns))];
    const titleKeywords = [...new Set(stringArray(match.titleKeywords))];
    if (hosts.length === 0 && urlPatterns.length === 0 && titleKeywords.length === 0) continue;
    const base = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : 'rule_' + index;
    let id = base;
    let suffix = 2;
    while (seen.has(id)) {
      id = base + '_' + suffix;
      suffix += 1;
    }
    seen.add(id);
    const color = typeof raw.color === 'string' && GROUP_COLORS.includes(raw.color) ? raw.color : null;
    out.push({
      id,
      name,
      priority: Math.round(clamp(raw.priority, 0, 999, 0)),
      color,
      enabled: raw.enabled !== false,
      match: { hosts, urlPatterns, titleKeywords },
    });
  }
  return out;
}

export { normalizeCustomRules };

/** Merge stored settings over defaults and sanitise every field. */
export function normalizeSettings(stored) {
  const merged = mergeKnown(DEFAULT_SETTINGS, isObject(stored) ? stored : {});
  const s = {
    ...merged,
    schemaVersion: SCHEMA_VERSION,
    general: {
      ...merged.general,
      autoGroup: Boolean(merged.general.autoGroup),
      scope: merged.general.scope === 'all' ? 'all' : 'window',
      includePinned: Boolean(merged.general.includePinned),
      minGroupSize: clamp(merged.general.minGroupSize, 2, 5, 2),
      dissolveSingletons: Boolean(merged.general.dissolveSingletons),
      debounceMs: clamp(merged.general.debounceMs, 200, 1500, 400),
      triggers: {
        created: Boolean(merged.general.triggers.created),
        updated: Boolean(merged.general.triggers.updated),
        moved: Boolean(merged.general.triggers.moved),
        activated: Boolean(merged.general.triggers.activated),
      },
    },
    grouping: {
      ...merged.grouping,
      normalization: merged.grouping.normalization === 'hostname' ? 'hostname' : 'registrableDomain',
      stripWww: Boolean(merged.grouping.stripWww),
      colorMode: merged.grouping.colorMode === 'fixed' ? 'fixed' : 'deterministic',
      collapseNewGroups: Boolean(merged.grouping.collapseNewGroups),
      sortMode: 'none',
    },
    rules: {
      browserPages: { enabled: merged.rules.browserPages.enabled !== false },
      excludedDomains: stringArray(merged.rules.excludedDomains),
      excludedUrlPrefixes: stringArray(merged.rules.excludedUrlPrefixes),
      domainGroups: normalizeDomainGroups(merged.rules.domainGroups),
      custom: normalizeCustomRules(merged.rules.custom),
    },
    appearance: {
      theme: ['system', 'dark', 'light'].includes(merged.appearance.theme) ? merged.appearance.theme : 'system',
      language: ['auto', 'en', 'zh_CN'].includes(merged.appearance.language) ? merged.appearance.language : 'auto',
    },
    meta: {
      ...merged.meta,
      uiLanguage: typeof merged.meta.uiLanguage === 'string' ? merged.meta.uiLanguage : '',
    },
  };
  return s;
}
