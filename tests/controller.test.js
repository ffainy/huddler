import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createController } from '../src/background/controller.js';
import { normalizeSettings } from '../src/core/settings.js';
import { createFakeBrowser, tab } from './helpers/fake-browser.js';

function build(settings, tabs, groups = [], uiLanguage = '') {
  const fake = createFakeBrowser({
    tabs,
    groups,
    uiLanguage,
    storage: { settings: normalizeSettings(settings) },
  });
  const controller = createController(fake.api);
  return { fake, controller };
}

async function boot(options) {
  const { fake, controller } = build(options.settings, options.tabs, options.groups, options.uiLanguage);
  controller.register();
  await controller.ready();
  return { fake, controller };
}

async function tick(ms = 400) {
  await vi.advanceTimersByTimeAsync(ms);
}

const writes = (fake) => fake.calls.filter((call) => call.fn === 'group' || call.fn === 'update');

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('controller auto-grouping', () => {
  it('does nothing on tab events while auto-grouping is off', async () => {
    const { fake } = await boot({
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick();
    expect(writes(fake)).toHaveLength(0);
  });

  it('groups new same-site tabs after the settle delay', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick(150);
    expect(writes(fake)).toHaveLength(0);
    await tick(100);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([1, 2]);
  });

  it('coalesces a burst of tab events into one run', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick(100);
    fake.emit('updated', 2, { url: 'https://github.com/c' }, tab(2, 'https://github.com/c'));
    await tick(100);
    fake.emit('moved', 2, { windowId: 1, fromIndex: 1, toIndex: 0 });
    await tick(250);
    expect(fake.calls.filter((call) => call.fn === 'group')).toHaveLength(1);
  });

  it('honours the created trigger switch', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, triggers: { created: false } } },
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick();
    expect(writes(fake)).toHaveLength(0);
  });

  it('ignores title-only updates when no enabled title-keyword rule exists', async () => {
    const { fake } = await boot({
      settings: {
        general: { autoGroup: true, debounceMs: 200 },
        rules: {
          custom: [{ id: 'r1', name: 'Reviews', enabled: false, match: { titleKeywords: ['review'] } }],
        },
      },
      tabs: [
        tab(1, 'https://github.com/a', { title: 'Code review #1' }),
        tab(2, 'https://github.com/b', { title: 'Code review #2' }),
      ],
    });
    fake.emit('updated', 2, { title: 'Code review #2' }, fake.tabs[1]);
    await tick(250);
    expect(writes(fake)).toHaveLength(0);
  });

  it('triggers auto-grouping on title updates when a title-keyword rule is enabled', async () => {
    const { fake } = await boot({
      settings: {
        general: { autoGroup: true, debounceMs: 200 },
        rules: {
          custom: [{ id: 'r1', name: 'Reviews', color: 'orange', match: { titleKeywords: ['review'] } }],
        },
      },
      tabs: [
        tab(1, 'https://github.com/a', { title: 'Code review #1' }),
        tab(2, 'https://gitlab.com/b', { title: 'Code review #2' }),
      ],
    });
    fake.emit('updated', 2, { title: 'Code review #2' }, fake.tabs[1]);
    await tick(250);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([1, 2]);
  });

  it('skips auto-grouping events for incognito tabs', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { incognito: true }),
        tab(2, 'https://github.com/b', { incognito: true }),
      ],
    });
    fake.emit('created', fake.tabs[1]);
    fake.emit('updated', 2, { url: 'https://github.com/c' }, fake.tabs[1]);
    await tick(2000);
    expect(writes(fake)).toHaveLength(0);
  });

  it('adds a single new tab to an existing same-site group without touching its look', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b'),
      ],
      groups: [{ id: 7, windowId: 1, title: 'Work', color: 'red' }],
    });
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick(250);
    const groups = fake.calls.filter((call) => call.fn === 'group');
    expect(groups).toHaveLength(1);
    expect(groups[0].options.groupId).toBe(7);
    expect(groups[0].options.tabIds).toEqual([2]);
    expect(fake.calls.filter((call) => call.fn === 'update')).toHaveLength(0);
  });

  it('creates a local group instead of joining a memberless group from another workspace', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a'),
        tab(2, 'https://github.com/b'),
      ],
      // Simulates Zen Browser: tabGroups.query returns a group from workspace 2
      // whose tabs are absent from tabs.query (active workspace 1 only).
      groups: [{ id: 99, windowId: 1, title: 'github.com', color: 'red' }],
    });
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick(250);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.groupId).toBeUndefined();
    expect(grouped[0].options.createProperties).toEqual({ windowId: 1 });
    expect(grouped[0].options.tabIds).toEqual([1, 2]);
  });

  it('records the extension UI language', async () => {
    const { controller } = await boot({ uiLanguage: 'zh-CN', tabs: [] });
    expect(controller.getSettings().meta.uiLanguage).toBe('zh-CN');
  });

  it('runs once when the built-in browser pages rule is switched on', async () => {
    const { fake, controller } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 }, rules: { browserPages: { enabled: false } } },
      tabs: [tab(1, 'about:addons'), tab(2, 'chrome://settings')],
    });
    await controller.handleMessage({
      type: 'save-settings',
      settings: normalizeSettings({
        general: { autoGroup: true, debounceMs: 200 },
        rules: { browserPages: { enabled: true } },
      }),
    });
    await tick(350);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([1, 2]);
  });

  it('runs once when auto-grouping is switched on in settings', async () => {
    const { fake, controller } = await boot({
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    await controller.handleMessage({
      type: 'save-settings',
      settings: normalizeSettings({ general: { autoGroup: true, debounceMs: 200 } }),
    });
    await tick(350);
    expect(fake.calls.filter((call) => call.fn === 'group')).toHaveLength(1);
  });

  it('clears cached signatures on save-settings even if storage.onChanged is not attached', async () => {
    const { fake, controller } = build(
      { general: { minGroupSize: 3 } },
      [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    );
    await controller.ready();
    await controller.handleMessage({ type: 'huddle', windowId: 1 });
    expect(fake.calls.filter((call) => call.fn === 'group')).toHaveLength(0);

    await controller.handleMessage({
      type: 'save-settings',
      settings: normalizeSettings({ general: { minGroupSize: 2 } }),
    });
    await controller.handleMessage({ type: 'huddle', windowId: 1 });
    expect(fake.calls.filter((call) => call.fn === 'group')).toHaveLength(1);
  });

  function removeTab(fake, id) {
    const index = fake.tabs.findIndex((entry) => entry.id === id);
    const removed = fake.tabs.splice(index, 1)[0];
    fake.emit('removed', id, { windowId: removed.windowId, isWindowClosing: false });
  }

  it('dissolves a group left with one tab when the option is on', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, dissolveSingletons: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
      ],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    removeTab(fake, 2);
    await tick(250);
    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(1);
    expect(fake.calls.find((call) => call.fn === 'ungroup').tabIds).toEqual([1]);
    expect(fake.groups).toHaveLength(0);
  });

  it('keeps a singleton group when the option is off', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
      ],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    removeTab(fake, 2);
    await tick(250);
    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(0);
  });

  it('does not dissolve a group that still has two tabs', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, dissolveSingletons: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
        tab(3, 'https://github.com/c', { groupId: 7 }),
      ],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    removeTab(fake, 3);
    await tick(250);
    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(0);
  });

  it('does not dissolve singleton groups during a manual huddle', async () => {
    const { fake, controller } = await boot({
      settings: { general: { autoGroup: true, dissolveSingletons: true, debounceMs: 200 } },
      tabs: [tab(1, 'https://github.com/a', { groupId: 7 })],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    await controller.run(1, 'manual');
    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(0);
  });

  it('dissolves existing singleton groups when the option is switched on', async () => {
    const { fake, controller } = await boot({
      tabs: [tab(1, 'https://github.com/a', { groupId: 7 })],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    await controller.handleMessage({
      type: 'save-settings',
      settings: normalizeSettings({ general: { autoGroup: true, dissolveSingletons: true, debounceMs: 200 } }),
    });
    await tick(350);
    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(1);
    expect(fake.groups).toHaveLength(0);
  });
});

describe('controller multi-window scope', () => {
  it('leaves background windows alone in current-window scope, then tidies on focus', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, scope: 'window', debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a'),
        tab(2, 'https://github.com/a', { windowId: 2 }),
        tab(3, 'https://github.com/b', { windowId: 2 }),
      ],
    });
    fake.emit('created', tab(3, 'https://github.com/b', { windowId: 2 }));
    await tick(250);
    expect(fake.calls.filter((call) => call.fn === 'group')).toHaveLength(0);

    fake.focusWindow(2);
    await tick(250);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([2, 3]);
    expect(grouped[0].options.createProperties.windowId).toBe(2);
  });

  it('tidies every window in all-windows scope', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, scope: 'all', debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a'),
        tab(2, 'https://github.com/a', { windowId: 2 }),
        tab(3, 'https://github.com/b', { windowId: 2 }),
      ],
    });
    fake.emit('created', tab(3, 'https://github.com/b', { windowId: 2 }));
    await tick(250);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([2, 3]);
    expect(grouped[0].options.createProperties.windowId).toBe(2);
  });

  it('lets a manual huddle run in a window that is not focused', async () => {
    const { fake, controller } = await boot({
      settings: { general: { autoGroup: true, scope: 'window', debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a'),
        tab(2, 'https://github.com/a', { windowId: 2 }),
        tab(3, 'https://github.com/b', { windowId: 2 }),
      ],
    });
    await controller.run(2, 'manual');
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([2, 3]);
    expect(grouped[0].options.createProperties.windowId).toBe(2);
  });
});

function coldStart(options) {
  const fake = createFakeBrowser({
    storageDelay: 100,
    tabs: options.tabs || [],
    groups: options.groups || [],
    storage: { settings: normalizeSettings(options.settings) },
  });
  const controller = createController(fake.api);
  controller.register();
  controller.init = controller.ready();
  return { fake, controller };
}

describe('controller cold start (MV3 event page)', () => {
  it('registers every listener synchronously, before any load', () => {
    const { fake, controller } = build({}, []);
    controller.register();
    for (const name of [
      'created', 'updated', 'activated', 'moved', 'attached', 'detached', 'removed',
      'windowRemoved', 'focusChanged', 'storageChanged', 'message',
    ]) {
      expect(fake.events[name].size, name).toBe(1);
    }
  });

  it('groups after a tab event that arrives while settings are still loading', async () => {
    const { fake } = coldStart({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    // The wake-up event is dispatched while storage.local.get is pending.
    fake.emit('created', tab(2, 'https://github.com/b'));
    await tick(50);
    expect(writes(fake)).toHaveLength(0);

    await tick(500);
    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([1, 2]);
  });

  it('tidies once when the change that woke the page enabled auto-grouping', async () => {
    const before = normalizeSettings({ general: { autoGroup: false, debounceMs: 200 } });
    const { fake } = coldStart({
      settings: before,
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    const after = normalizeSettings({ general: { autoGroup: true, debounceMs: 200 } });
    fake.store.settings = after;
    fake.emit('storageChanged', { settings: { oldValue: before, newValue: after } }, 'local');
    await tick(50);
    expect(writes(fake)).toHaveLength(0);

    await tick(500);
    expect(fake.calls.filter((call) => call.fn === 'group')).toHaveLength(1);
  });

  it('answers a popup message that arrives while settings are still loading', async () => {
    const { fake } = coldStart({
      settings: { general: { autoGroup: true } },
      tabs: [tab(1, 'https://github.com/a')],
    });
    let response;
    fake.emit('message', { type: 'get-state', windowId: 1 }, {}, (value) => {
      response = value;
    });
    expect(response).toBeUndefined();
    await tick(150);
    expect(response).toBeTruthy();
    expect(response.error).toBeUndefined();
    expect(response.tabCount).toBe(1);
    expect(response.settings.general.autoGroup).toBe(true);
  });
});

describe('controller fresh tabs', () => {
  const grouped = [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }];

  it('takes an off-site tab the browser dropped into a group back out', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
        tab(3, 'https://example.com/x', { groupId: 7 }),
      ],
      groups: grouped,
    });
    fake.emit('created', tab(3, 'https://example.com/x', { groupId: 7 }));
    await tick(250);

    const ungrouped = fake.calls.filter((call) => call.fn === 'ungroup');
    expect(ungrouped).toHaveLength(1);
    expect(ungrouped[0].tabIds).toEqual([3]);
    expect(fake.tabs.find((t) => t.id === 3).groupId).toBe(-1);
  });

  it('rechecks once after the browser attaches the new tab to its group', async () => {
    const { fake } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
        tab(3, 'https://example.com/x'),
      ],
      groups: grouped,
    });
    fake.emit('created', tab(3, 'https://example.com/x'));
    await tick(250);
    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(0);

    // The browser attaches the tab to the opener's group after the first run.
    fake.tabs.find((t) => t.id === 3).groupId = 7;
    await tick(1400);

    const ungrouped = fake.calls.filter((call) => call.fn === 'ungroup');
    expect(ungrouped).toHaveLength(1);
    expect(ungrouped[0].tabIds).toEqual([3]);
    expect(fake.tabs.find((t) => t.id === 3).groupId).toBe(-1);
  });

  it('leaves a tab alone once it is no longer fresh', async () => {
    const { fake, controller } = await boot({
      settings: { general: { autoGroup: true, debounceMs: 200 } },
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
        tab(3, 'https://example.com/x', { groupId: 7 }),
      ],
      groups: grouped,
    });
    fake.emit('created', tab(3, 'https://example.com/x', { groupId: 7 }));
    await tick(0);
    vi.clearAllTimers();
    await vi.advanceTimersByTimeAsync(16000);
    await controller.run(1, 'auto');

    expect(fake.calls.filter((call) => call.fn === 'ungroup')).toHaveLength(0);
    expect(fake.tabs.find((t) => t.id === 3).groupId).toBe(7);
  });
});

describe('controller manual huddle', () => {
  it('joins a lone internal page to the existing browser pages group', async () => {
    const { fake, controller } = await boot({
      tabs: [
        tab(1, 'about:addons', { groupId: 7 }),
        tab(2, 'about:config'),
      ],
      groups: [{ id: 7, windowId: 1, title: '浏览器页面', color: 'blue' }],
    });
    await controller.handleMessage({ type: 'huddle', windowId: 1 });

    const grouped = fake.calls.filter((call) => call.fn === 'group');
    expect(grouped).toHaveLength(1);
    expect(grouped[0].options.tabIds).toEqual([2]);
    expect(grouped[0].options.groupId).toBe(7);
    expect(fake.tabs.find((t) => t.id === 2).groupId).toBe(7);
  });
});

describe('controller popup preview', () => {
  it('hands the popup real plans instead of a bare has-work flag', async () => {
    const { controller } = await boot({
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    const state = await controller.handleMessage({ type: 'get-state', windowId: 1 });
    expect(state.preview.hasWork).toBe(true);
    expect(state.preview.plans).toHaveLength(1);
    expect(state.preview.plans[0].tabIds).toEqual([1, 2]);
  });

  it('explains that auto mode would join a lone tab', async () => {
    const { controller } = await boot({
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b'),
      ],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    const state = await controller.handleMessage({ type: 'get-state', windowId: 1 });
    expect(state.preview.hasWork).toBe(false);
    expect(state.preview.plans).toEqual([]);
    expect(state.preview.autoOnly.count).toBe(1);
    expect(state.preview.autoOnly.tabCount).toBe(1);
  });

  it('only counts groups with visible tabs in the current snapshot', async () => {
    const { controller } = await boot({
      tabs: [tab(1, 'https://github.com/a')],
      groups: [{ id: 99, windowId: 1, title: 'github.com', color: 'red' }],
    });
    const state = await controller.handleMessage({ type: 'get-state', windowId: 1 });
    expect(state.groupCount).toBe(0);
  });

  it('removes both bare and www-prefixed exact entries on include-host', async () => {
    const { controller } = await boot({
      settings: { rules: { excludedDomains: ['www.example.com', 'other.test'] } },
      tabs: [tab(1, 'https://www.example.com/a')],
    });
    const result = await controller.handleMessage({ type: 'include-host', host: 'example.com' });
    expect(result.settings.rules.excludedDomains).toEqual(['other.test']);
  });
});
