import { describe, expect, it } from 'vitest';
import { plan, summarize } from '../src/core/planner.js';
import { normalizeSettings } from '../src/core/settings.js';
import { tab } from './helpers/fake-browser.js';

function settings(overrides = {}) {
  return normalizeSettings(overrides);
}

describe('plan', () => {
  it('groups tabs of the same site', () => {
    const tabs = [
      tab(1, 'https://github.com/a'),
      tab(2, 'https://github.com/b'),
      tab(3, 'https://example.com/'),
    ];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings() });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].title).toBe('github.com');
    expect(result.plans[0].tabIds).toEqual([1, 2]);
    expect(result.plans[0].create).toBe(true);
    expect(result.skipped['too-few']).toBe(1);
  });

  it('groups subdomains under the registrable domain', () => {
    const tabs = [tab(1, 'https://docs.github.com/a'), tab(2, 'https://gist.github.com/b')];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings() });
    expect(result.plans[0].key).toBe('github.com');
    expect(result.plans[0].tabIds).toEqual([1, 2]);
  });

  it('skips pinned, ungroupable and excluded tabs', () => {
    const tabs = [
      tab(1, 'https://a.example.com/', { pinned: true }),
      tab(2, 'file:///c:/secret'),
      tab(3, 'https://blocked.test/one'),
      tab(4, 'https://blocked.test/two'),
    ];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({ rules: { excludedDomains: ['blocked.test'] } }),
    });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped.pinned).toBe(1);
    expect(result.skipped.ungroupable).toBe(1);
    expect(result.skipped.excluded).toBe(2);
  });

  it('never pulls tabs out of an existing group', () => {
    const tabs = [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b', { groupId: 7 })];
    const result = plan({ windowId: 1, tabs, groups: [{ id: 7, title: 'Read later', color: 'blue' }], settings: settings() });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped['already-grouped']).toBe(1);
  });

  it('skips hidden tabs and split-view tabs', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { hidden: true }),
      tab(2, 'https://github.com/b', { splitViewId: 5 }),
      tab(3, 'https://github.com/c'),
    ];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings() });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped.hidden).toBe(1);
    expect(result.skipped['split-view']).toBe(1);
    expect(result.skipped['too-few']).toBe(1);
  });

  it('skips incognito tabs in both grouping and fresh-tab leaves', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { incognito: true }),
      tab(2, 'https://github.com/b', { incognito: true }),
      tab(3, 'https://github.com/c', { incognito: true, groupId: 7 }),
      tab(4, 'https://example.com/x', { incognito: true, groupId: 7 }),
    ];
    const groups = [{ id: 7, title: 'github.com', color: 'blue' }];
    const result = plan({
      windowId: 1,
      tabs,
      groups,
      settings: settings(),
      mode: 'auto',
      freshTabs: new Set([4]),
    });
    expect(result.plans).toHaveLength(0);
    expect(result.leaves).toHaveLength(0);
    expect(result.skipped.incognito).toBe(4);
  });

  it('treats a missing or -1 splitViewId as a normal tab', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { splitViewId: -1 }),
      tab(2, 'https://github.com/b'),
    ];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings() });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].tabIds).toEqual([1, 2]);
  });

  it('does not join a mixed group even when its title matches', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://example.com/a', { groupId: 7 }),
      tab(3, 'https://github.com/b'),
      tab(4, 'https://github.com/c'),
    ];
    const groups = [{ id: 7, title: 'github.com', color: 'red' }];
    const result = plan({ windowId: 1, tabs, groups, settings: settings(), mode: 'auto' });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].create).toBe(true);
    expect(result.plans[0].targetGroupId).toBe(-1);
    expect(result.plans[0].tabIds).toEqual([3, 4]);
  });

  it('merges different domains into one named cluster', () => {
    const tabs = [tab(1, 'https://github.com/a'), tab(2, 'https://docs.gitlab.com/b')];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({
        rules: {
          domainGroups: [{ id: 'dg_work', title: 'Work', domains: ['github.com', '*.gitlab.com'], color: 'purple' }],
        },
      }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].key).toBe('cluster:dg_work');
    expect(result.plans[0].title).toBe('Work');
    expect(result.plans[0].color).toBe('purple');
    expect(result.plans[0].tabIds).toEqual([1, 2]);
  });

  it('reuses an existing group that belongs to the same domain cluster', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://docs.gitlab.com/b', { groupId: 7 }),
      tab(3, 'https://github.com/c'),
    ];
    const groups = [{ id: 7, title: 'Work', color: 'purple' }];
    const result = plan({
      windowId: 1,
      tabs,
      groups,
      mode: 'auto',
      settings: settings({
        rules: {
          domainGroups: [{ id: 'dg_work', title: 'Work', domains: ['github.com', '*.gitlab.com'], color: 'purple' }],
        },
      }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].targetGroupId).toBe(7);
    expect(result.plans[0].create).toBe(false);
  });

  it('does not join a mixed group when only part of it belongs to the cluster', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://example.com/b', { groupId: 7 }),
      tab(3, 'https://github.com/c'),
    ];
    const groups = [{ id: 7, title: 'Work', color: 'purple' }];
    const result = plan({
      windowId: 1,
      tabs,
      groups,
      mode: 'auto',
      settings: settings({
        rules: {
          domainGroups: [{ id: 'dg_work', title: 'Work', domains: ['github.com'], color: 'purple' }],
        },
      }),
    });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped['too-few']).toBe(1);
  });

  it('keeps excluded domains out even when a cluster would match them', () => {
    const tabs = [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({
        rules: {
          excludedDomains: ['github.com'],
          domainGroups: [{ id: 'dg_work', title: 'Work', domains: ['github.com'] }],
        },
      }),
    });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped.excluded).toBe(2);
  });

  it('does not reuse a memberless group even when its title matches (e.g. another Zen workspace)', () => {
    const tabs = [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')];
    const groups = [{ id: 4, title: 'github.com', color: 'red' }];
    for (const mode of ['manual', 'auto']) {
      const result = plan({ windowId: 1, tabs, groups, settings: settings(), mode });
      expect(result.plans).toHaveLength(1);
      expect(result.plans[0].targetGroupId).toBe(-1);
      expect(result.plans[0].create).toBe(true);
      expect(result.plans[0].tabIds).toEqual([1, 2]);
    }
  });

  it('keeps the existing title and color when joining an active same-site group', () => {
    const tabs = [
      tab(1, 'https://example.com/a', { groupId: 8 }),
      tab(2, 'https://example.com/b'),
      tab(3, 'https://example.com/c'),
    ];
    const groups = [{ id: 8, title: 'My Example', color: 'blue' }];
    const result = plan({ windowId: 1, tabs, groups, settings: settings() });
    expect(result.plans[0].targetGroupId).toBe(8);
    expect(result.plans[0].title).toBe('My Example');
    expect(result.plans[0].color).toBe('blue');
    expect(result.plans[0].create).toBe(false);
    expect(result.plans[0].tabIds).toEqual([2, 3]);
  });

  it('starts a new group when no existing group carries the same title', () => {
    const tabs = [tab(1, 'https://example.com/b'), tab(2, 'https://example.com/c')];
    const groups = [{ id: 8, title: 'Reading', color: 'blue' }];
    const result = plan({ windowId: 1, tabs, groups, settings: settings() });
    expect(result.plans[0].targetGroupId).toBe(-1);
    expect(result.plans[0].create).toBe(true);
  });

  it('produces a stable order-independent signature', () => {
    const a = plan({
      windowId: 1,
      tabs: [tab(1, 'https://a.com/'), tab(2, 'https://a.com/x'), tab(3, 'https://b.com/'), tab(4, 'https://b.com/y')],
      groups: [],
      settings: settings(),
    });
    const b = plan({
      windowId: 1,
      tabs: [tab(3, 'https://b.com/'), tab(4, 'https://b.com/y'), tab(1, 'https://a.com/'), tab(2, 'https://a.com/x')],
      groups: [],
      settings: settings(),
    });
    expect(a.signature).toBe(b.signature);
    expect(a.signature).not.toBe('');
  });

  it('joins a lone new tab to an existing same-site group in auto mode', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://github.com/b'),
    ];
    const groups = [{ id: 7, title: 'Work', color: 'red' }];
    const result = plan({ windowId: 1, tabs, groups, settings: settings(), mode: 'auto' });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].targetGroupId).toBe(7);
    expect(result.plans[0].create).toBe(false);
    expect(result.plans[0].title).toBe('Work');
    expect(result.plans[0].color).toBe('red');
    expect(result.plans[0].tabIds).toEqual([2]);
  });

  it('leaves a lone new tab alone in manual mode', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://github.com/b'),
    ];
    const groups = [{ id: 7, title: 'Work', color: 'red' }];
    const result = plan({ windowId: 1, tabs, groups, settings: settings() });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped['too-few']).toBe(1);
  });

  it('adds a new batch to the existing same-site group instead of duplicating it', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://github.com/b', { groupId: 7 }),
      tab(3, 'https://github.com/c'),
      tab(4, 'https://github.com/d'),
    ];
    const groups = [{ id: 7, title: 'Work', color: 'red' }];
    const result = plan({ windowId: 1, tabs, groups, settings: settings(), mode: 'auto' });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].targetGroupId).toBe(7);
    expect(result.plans[0].create).toBe(false);
    expect(result.plans[0].tabIds).toEqual([3, 4]);
  });

  it('respects the minimum group size', () => {
    const tabs = [tab(1, 'https://a.com/'), tab(2, 'https://a.com/x'), tab(3, 'https://b.com/')];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings({ general: { minGroupSize: 3 } }) });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped['too-few']).toBe(3);
  });

  it('groups tabs by a custom rule before domain groups', () => {
    const tabs = [tab(1, 'https://github.com/a'), tab(2, 'https://docs.gitlab.com/b')];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({
        rules: {
          custom: [{ id: 'r1', name: 'Code', color: 'orange', match: { hosts: ['github.com', '*.gitlab.com'] } }],
        },
      }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].key).toBe('rule:r1');
    expect(result.plans[0].title).toBe('Code');
    expect(result.plans[0].color).toBe('orange');
    expect(result.plans[0].tabIds).toEqual([1, 2]);
  });

  it('lets a matching custom rule win over a domain group', () => {
    const tabs = [
      tab(1, 'https://github.com/a/pull/1'),
      tab(2, 'https://github.com/b/pull/2'),
      tab(3, 'https://gitlab.com/c/pull/3'),
      tab(4, 'https://gitlab.com/d/pull/4'),
    ];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({
        rules: {
          custom: [{ id: 'r1', name: 'PRs', match: { hosts: ['github.com'], urlPatterns: ['/pull/'] } }],
          domainGroups: [{ id: 'dg_work', title: 'Work', domains: ['github.com', 'gitlab.com'] }],
        },
      }),
    });
    const keys = result.plans.map((entry) => entry.key).sort();
    expect(keys).toEqual(['cluster:dg_work', 'rule:r1']);
  });

  it('reuses an existing group whose members all match one custom rule', () => {
    const tabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://github.com/b', { groupId: 7 }),
      tab(3, 'https://github.com/c'),
    ];
    const groups = [{ id: 7, title: 'Code', color: 'orange' }];
    const result = plan({
      windowId: 1,
      tabs,
      groups,
      mode: 'auto',
      settings: settings({ rules: { custom: [{ id: 'r1', name: 'Code', match: { hosts: ['github.com'] } }] } }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].targetGroupId).toBe(7);
    expect(result.plans[0].create).toBe(false);
  });

  it('groups browser internal pages into one built-in group', () => {
    const tabs = [
      tab(1, 'about:addons'),
      tab(2, 'chrome://settings'),
      tab(3, 'about:blank'),
    ];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({ meta: { uiLanguage: 'zh-CN' } }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].key).toBe('builtin:browser-pages');
    expect(result.plans[0].title).toBe('浏览器页面');
    expect(result.plans[0].tabIds).toEqual([1, 2]);
    expect(result.skipped.ungroupable).toBe(1);
  });

  it('does not group internal pages when the built-in rule is disabled', () => {
    const tabs = [tab(1, 'about:addons'), tab(2, 'chrome://settings')];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({ rules: { browserPages: { enabled: false } } }),
    });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped.ungroupable).toBe(2);
  });

  it('lets an excluded url prefix keep internal pages out', () => {
    const tabs = [tab(1, 'about:addons'), tab(2, 'about:preferences')];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({ rules: { excludedUrlPrefixes: ['about:'] } }),
    });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped.excluded).toBe(2);
  });

  it('reuses an existing built-in browser pages group', () => {
    const tabs = [
      tab(1, 'about:addons', { groupId: 7 }),
      tab(2, 'chrome://settings'),
    ];
    const groups = [{ id: 7, title: '浏览器页面', color: 'blue' }];
    const result = plan({
      windowId: 1,
      tabs,
      groups,
      mode: 'auto',
      settings: settings({ meta: { uiLanguage: 'zh-CN' } }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].targetGroupId).toBe(7);
    expect(result.plans[0].create).toBe(false);
    expect(result.plans[0].title).toBe('浏览器页面');
    expect(result.plans[0].tabIds).toEqual([2]);
  });

  it('joins a lone internal page to the browser pages group in manual mode', () => {
    const tabs = [
      tab(1, 'about:addons', { groupId: 7 }),
      tab(2, 'about:config'),
    ];
    const groups = [{ id: 7, title: '浏览器页面', color: 'blue' }];
    const result = plan({
      windowId: 1,
      tabs,
      groups,
      settings: settings({ meta: { uiLanguage: 'zh-CN' } }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].key).toBe('builtin:browser-pages');
    expect(result.plans[0].targetGroupId).toBe(7);
    expect(result.plans[0].tabIds).toEqual([2]);
  });

  it('does not create a lone internal page group in manual mode', () => {
    const tabs = [tab(1, 'about:config')];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings() });
    expect(result.plans).toHaveLength(0);
    expect(result.skipped['too-few']).toBe(1);
  });

  it('lets a custom rule override the built-in browser pages group', () => {
    const tabs = [tab(1, 'about:addons'), tab(2, 'about:preferences')];
    const result = plan({
      windowId: 1,
      tabs,
      groups: [],
      settings: settings({
        rules: { custom: [{ id: 'r1', name: 'Browser tools', match: { urlPatterns: ['about:'] } }] },
        meta: { uiLanguage: 'zh-CN' },
      }),
    });
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].key).toBe('rule:r1');
    expect(result.plans[0].title).toBe('Browser tools');
    expect(result.plans[0].tabIds).toEqual([1, 2]);
  });

  it('exposes plans in the popup summary', () => {
    const tabs = [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')];
    const result = plan({ windowId: 1, tabs, groups: [], settings: settings() });
    const preview = summarize(result);
    expect(preview.hasWork).toBe(true);
    expect(preview.plans).toHaveLength(1);
    expect(preview.plans[0].tabIds).toEqual([1, 2]);
    expect(preview.leaves).toBe(0);
  });

  describe('fresh tabs dragged into a group by the browser', () => {
    const groups = [{ id: 7, title: 'github.com', color: 'blue' }];
    const baseTabs = [
      tab(1, 'https://github.com/a', { groupId: 7 }),
      tab(2, 'https://github.com/b', { groupId: 7 }),
      tab(3, 'https://example.com/x', { groupId: 7 }),
    ];

    it('asks an off-site fresh tab to leave in auto mode', () => {
      const result = plan({
        windowId: 1,
        tabs: baseTabs,
        groups,
        settings: settings(),
        mode: 'auto',
        freshTabs: new Set([3]),
      });
      expect(result.plans).toHaveLength(0);
      expect(result.leaves).toHaveLength(1);
      expect(result.leaves[0].key).toBe('leave:7:example.com');
      expect(result.leaves[0].tabIds).toEqual([3]);
      expect(result.signature).toContain('leave:7:example.com');
    });

    it('never moves a tab the user put there themselves', () => {
      const result = plan({
        windowId: 1,
        tabs: baseTabs,
        groups,
        settings: settings(),
        mode: 'auto',
      });
      expect(result.leaves).toHaveLength(0);
    });

    it('does not leave a fresh tab in an already mixed group', () => {
      const tabs = [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://example.com/b', { groupId: 7 }),
        tab(3, 'https://gitlab.com/c', { groupId: 7 }),
      ];
      const result = plan({
        windowId: 1,
        tabs,
        groups: [{ id: 7, title: 'Mixed', color: 'red' }],
        settings: settings(),
        mode: 'auto',
        freshTabs: new Set([3]),
      });
      expect(result.leaves).toHaveLength(0);
    });

    it('keeps a fresh tab that matches the group site', () => {
      const tabs = [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
        tab(3, 'https://github.com/c', { groupId: 7 }),
      ];
      const result = plan({
        windowId: 1,
        tabs,
        groups,
        settings: settings(),
        mode: 'auto',
        freshTabs: new Set([3]),
      });
      expect(result.leaves).toHaveLength(0);
    });

    it('never leaves anything in manual mode', () => {
      const result = plan({
        windowId: 1,
        tabs: baseTabs,
        groups,
        settings: settings(),
        freshTabs: new Set([3]),
      });
      expect(result.leaves).toHaveLength(0);
    });
  });
});
