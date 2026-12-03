/**
 * Browser-built-in pages (Firefox about:, Chrome chrome://) are not ordinary
 * sites: hostnameFromUrl() and domainKey() only understand http(s). This module
 * provides the small, controlled allow-list used by the built-in rule.
 */
export const BROWSER_PAGES_KEY = 'builtin:browser-pages';

const ABOUT_EXCLUDED = new Set([
  'blank',
  'newtab',
  'home',
  'privatebrowsing',
  'welcome',
  'reader',
  'sessionrestore',
  'restartrequired',
  'tabcrashed',
  'certerror',
  'neterror',
  'blocked',
  'wrongurl',
]);

const CHROME_EXCLUDED = new Set([
  'newtab',
  'new-tab-page',
  'new-tab-page-third-party',
  'welcome',
  'print',
  'print-preview',
  'network-error',
  'ssl',
  'crashed',
  'restart',
  'shutdown',
  'hang',
  'kill',
  'crash',
  'dino',
]);

/**
 * Return the browser family for a built-in page that should be grouped, or
 * null for ordinary web pages and transient/error pages.
 * @param {string} url
 * @returns {'about'|'chrome'|null}
 */
export function browserInternalPageKind(url) {
  if (typeof url !== 'string' || !url) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol === 'about:') {
    const page = String(parsed.pathname || '').replace(/^\/+/, '').toLowerCase();
    if (!page || ABOUT_EXCLUDED.has(page)) return null;
    return 'about';
  }
  if (parsed.protocol === 'chrome:') {
    const page = String(parsed.hostname || '').toLowerCase();
    if (!page || CHROME_EXCLUDED.has(page)) return null;
    return 'chrome';
  }
  return null;
}

/**
 * Localised default group title. Explicit appearance.language wins; in auto
 * mode the controller records the extension UI language in meta.uiLanguage.
 * @param {object} settings
 * @returns {string}
 */
export function browserPagesTitle(settings) {
  const appearance = settings && settings.appearance;
  const language = appearance && appearance.language;
  if (language === 'zh_CN') return '浏览器页面';
  if (language === 'en') return 'Browser pages';
  const uiLanguage = settings && settings.meta && settings.meta.uiLanguage;
  return String(uiLanguage || '').toLowerCase().startsWith('zh') ? '浏览器页面' : 'Browser pages';
}
