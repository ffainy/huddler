import { describe, expect, it } from 'vitest';
import { normalizeSettings } from '../src/core/settings.js';
import { matchCustomRule } from '../src/util/rules.js';
import { tab } from './helpers/fake-browser.js';

function settings(custom) {
  return normalizeSettings({ rules: { custom } });
}

describe('matchCustomRule', () => {
  it('requires every filled field to match', () => {
    const s = settings([
      { id: 'r1', name: 'Reviews', match: { hosts: ['github.com'], urlPatterns: ['/pull/'], titleKeywords: ['review'] } },
    ]);
    const hit = tab(1, 'https://github.com/a/pull/7', { title: 'Review this PR' });
    const wrongTitle = tab(2, 'https://github.com/a/pull/8', { title: 'Unrelated' });
    const wrongPath = tab(3, 'https://github.com/a/issues/9', { title: 'Review this issue' });
    expect(matchCustomRule(hit, s).name).toBe('Reviews');
    expect(matchCustomRule(wrongTitle, s)).toBeNull();
    expect(matchCustomRule(wrongPath, s)).toBeNull();
  });

  it('matches URL and title substrings without case sensitivity', () => {
    const s = settings([{ id: 'r1', name: 'Docs', match: { urlPatterns: ['/DOCS/'], titleKeywords: ['Reference'] } }]);
    const hit = tab(1, 'https://example.com/docs/start', { title: 'API reference' });
    expect(matchCustomRule(hit, s).name).toBe('Docs');
  });

  it('matches a wildcard host for www when stripWww folds it', () => {
    const s = settings([{ id: 'r1', name: 'Example', match: { hosts: ['*.example.com'] } }]);
    expect(matchCustomRule(tab(1, 'https://www.example.com/a'), s).name).toBe('Example');
    expect(matchCustomRule(tab(2, 'https://docs.example.com/a'), s).name).toBe('Example');
    expect(matchCustomRule(tab(3, 'https://example.com/a'), s)).toBeNull();
  });

  it('skips disabled rules', () => {
    const s = settings([{ id: 'r1', name: 'Off', enabled: false, match: { hosts: ['github.com'] } }]);
    expect(matchCustomRule(tab(1, 'https://github.com/a'), s)).toBeNull();
  });

  it('uses the highest priority rule', () => {
    const s = settings([
      { id: 'low', name: 'Low', priority: 1, match: { hosts: ['github.com'] } },
      { id: 'high', name: 'High', priority: 10, match: { hosts: ['github.com'] } },
    ]);
    expect(matchCustomRule(tab(1, 'https://github.com/a'), s).name).toBe('High');
  });

  it('prefers more conditions, then an exact host, when priorities tie', () => {
    const broad = { id: 'broad', name: 'Broad', match: { hosts: ['*.example.com'] } };
    const exact = { id: 'exact', name: 'Exact', match: { hosts: ['www.example.com'] } };
    const narrow = { id: 'narrow', name: 'Narrow', match: { hosts: ['*.example.com'], urlPatterns: ['/docs/'] } };
    const target = tab(1, 'https://www.example.com/docs/start');
    expect(matchCustomRule(target, settings([broad, narrow])).name).toBe('Narrow');
    expect(matchCustomRule(target, settings([broad, exact])).name).toBe('Exact');
  });

  it('prefers the longer wildcard suffix when priorities and fields tie', () => {
    const broad = { id: 'broad', name: 'Broad', match: { hosts: ['*.example.com'] } };
    const narrow = { id: 'narrow', name: 'Narrow', match: { hosts: ['*.sub.example.com'] } };
    const target = tab(1, 'https://a.sub.example.com/docs');
    expect(matchCustomRule(target, settings([broad, narrow])).name).toBe('Narrow');
    expect(matchCustomRule(target, settings([narrow, broad])).name).toBe('Narrow');
  });

  it('normalises stored rules and gives duplicate ids a suffix', () => {
    const s = normalizeSettings({
      rules: {
        custom: [
          {
            id: 'a',
            name: ' One ',
            priority: 5000,
            color: 'neon',
            match: { hosts: [' GitHub.com ', '.EXAMPLE.com.', 'github.com'], urlPatterns: [' /pull/ '], titleKeywords: [' Review '] },
          },
          { id: 'a', name: 'Two', match: { urlPatterns: ['/issues/'] } },
          { id: 'bad', match: { hosts: ['x.com'] } },
          { id: 'empty', name: 'Empty', match: {} },
          'junk',
        ],
      },
    });
    expect(s.rules.custom).toHaveLength(2);
    expect(s.rules.custom[0]).toEqual({
      id: 'a',
      name: 'One',
      priority: 999,
      color: null,
      enabled: true,
      match: { hosts: ['github.com', 'example.com'], urlPatterns: ['/pull/'], titleKeywords: ['Review'] },
    });
    expect(s.rules.custom[1]).toMatchObject({ id: 'a_2', name: 'Two', priority: 0 });
  });
});
