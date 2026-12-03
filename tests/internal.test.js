import { describe, expect, it } from 'vitest';
import { BROWSER_PAGES_KEY, browserInternalPageKind, browserPagesTitle } from '../src/util/internal.js';
import { normalizeSettings } from '../src/core/settings.js';

describe('browserInternalPageKind', () => {
  it('recognises Firefox about: tool pages', () => {
    expect(browserInternalPageKind('about:addons')).toBe('about');
    expect(browserInternalPageKind('about:preferences#general')).toBe('about');
    expect(browserInternalPageKind('about:downloads')).toBe('about');
    expect(browserInternalPageKind('about:config')).toBe('about');
  });

  it('recognises Chrome chrome:// tool pages', () => {
    expect(browserInternalPageKind('chrome://settings')).toBe('chrome');
    expect(browserInternalPageKind('chrome://extensions/')).toBe('chrome');
    expect(browserInternalPageKind('chrome://downloads')).toBe('chrome');
    expect(browserInternalPageKind('chrome://history')).toBe('chrome');
  });

  it('ignores transient and error pages', () => {
    for (const url of [
      'about:blank',
      'about:newtab',
      'about:home',
      'about:privatebrowsing',
      'about:welcome',
      'about:reader?url=https%3A%2F%2Fexample.com',
      'about:sessionrestore',
      'about:certerror?e=nssBadCert',
      'about:neterror?e=netOffline',
      'chrome://newtab',
      'chrome://welcome',
      'chrome://print',
      'chrome://print-preview',
      'chrome://network-error',
      'chrome://dino',
    ]) {
      expect(browserInternalPageKind(url)).toBeNull();
    }
  });

  it('ignores ordinary and non-browser pages', () => {
    expect(browserInternalPageKind('https://example.com/')).toBeNull();
    expect(browserInternalPageKind('http://localhost:3000/')).toBeNull();
    expect(browserInternalPageKind('file:///c:/secret')).toBeNull();
    expect(browserInternalPageKind('not a url')).toBeNull();
    expect(browserInternalPageKind('')).toBeNull();
  });
});

describe('browserPagesTitle', () => {
  it('follows an explicit UI language', () => {
    expect(browserPagesTitle(normalizeSettings({ appearance: { language: 'zh_CN' } }))).toBe('浏览器页面');
    expect(browserPagesTitle(normalizeSettings({ appearance: { language: 'en' } }))).toBe('Browser pages');
  });

  it('uses the recorded UI language in auto mode', () => {
    expect(browserPagesTitle(normalizeSettings({ meta: { uiLanguage: 'zh-CN' } }))).toBe('浏览器页面');
    expect(browserPagesTitle(normalizeSettings({ meta: { uiLanguage: 'en-US' } }))).toBe('Browser pages');
    expect(browserPagesTitle(normalizeSettings(null))).toBe('Browser pages');
  });

  it('exposes a stable bucket key', () => {
    expect(BROWSER_PAGES_KEY).toBe('builtin:browser-pages');
  });
});
