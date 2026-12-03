import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/core/settings.js';

describe('normalizeSettings', () => {
  it('returns defaults for empty input', () => {
    const settings = normalizeSettings(undefined);
    expect(settings.general.minGroupSize).toBe(DEFAULT_SETTINGS.general.minGroupSize);
    expect(settings.general.dissolveSingletons).toBe(false);
    expect(settings.grouping.strategyId).toBe('domain');
    expect(settings.rules.excludedDomains).toEqual([]);
    expect(settings.rules.browserPages.enabled).toBe(true);
  });

  it('merges partial input without dropping siblings', () => {
    const settings = normalizeSettings({ general: { includePinned: true }, grouping: { normalization: 'hostname' } });
    expect(settings.general.includePinned).toBe(true);
    expect(settings.general.minGroupSize).toBe(2);
    expect(settings.grouping.normalization).toBe('hostname');
    expect(settings.grouping.stripWww).toBe(true);
  });

  it('clamps numbers and drops junk domains', () => {
    const settings = normalizeSettings({
      general: { minGroupSize: 9, debounceMs: 10 },
      rules: { excludedDomains: ['example.com', '  ', 42, ' a.com '] },
      appearance: { theme: 'neon' },
    });
    expect(settings.general.minGroupSize).toBe(5);
    expect(settings.general.debounceMs).toBe(200);
    expect(settings.rules.excludedDomains).toEqual(['example.com', 'a.com']);
    expect(settings.appearance.theme).toBe('system');
  });

  it('restores booleans from truthy junk', () => {
    const settings = normalizeSettings({ general: { includePinned: 'yes', dissolveSingletons: 'yes' } });
    expect(settings.general.includePinned).toBe(true);
    expect(settings.general.dissolveSingletons).toBe(true);
  });

  it('keeps the built-in browser pages rule unless it is explicitly disabled', () => {
    expect(normalizeSettings({ rules: { browserPages: { enabled: false } } }).rules.browserPages.enabled).toBe(false);
    expect(normalizeSettings({ rules: { browserPages: { enabled: 'yes' } } }).rules.browserPages.enabled).toBe(true);
  });

  it('records the extension UI language', () => {
    expect(normalizeSettings({ meta: { uiLanguage: 'zh-CN' } }).meta.uiLanguage).toBe('zh-CN');
    expect(normalizeSettings({ meta: { uiLanguage: 42 } }).meta.uiLanguage).toBe('');
  });

  it('keeps only the two supported tidy scopes', () => {
    expect(normalizeSettings(undefined).general.scope).toBe('window');
    expect(normalizeSettings({ general: { scope: 'all' } }).general.scope).toBe('all');
    expect(normalizeSettings({ general: { scope: 'everywhere' } }).general.scope).toBe('window');
  });

  it('sanitises domain groups and gives duplicate ids a suffix', () => {
    const settings = normalizeSettings({
      rules: {
        domainGroups: [
          { id: 'work', title: ' Work ', domains: ['github.com', ' *.gitlab.com ', '.EXAMPLE.com.', 'github.com'], color: 'purple' },
          { id: 'work', title: 'Second', domains: ['example.org'] },
          { title: 'No domains', domains: [] },
          { id: 'disabled', title: 'Off', domains: ['off.test'], enabled: false, color: 'neon' },
          'junk',
        ],
      },
    });
    expect(settings.rules.domainGroups).toHaveLength(3);
    expect(settings.rules.domainGroups[0]).toEqual({
      id: 'work',
      title: 'Work',
      domains: ['github.com', '*.gitlab.com', 'example.com'],
      color: 'purple',
      enabled: true,
    });
    expect(settings.rules.domainGroups[1]).toMatchObject({ id: 'work_2', title: 'Second', domains: ['example.org'] });
    expect(settings.rules.domainGroups[2]).toEqual({
      id: 'disabled',
      title: 'Off',
      domains: ['off.test'],
      color: null,
      enabled: false,
    });
  });
});
