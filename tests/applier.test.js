import { describe, expect, it } from 'vitest';
import { plan } from '../src/core/planner.js';
import { apply } from '../src/core/applier.js';
import { normalizeSettings } from '../src/core/settings.js';
import { createFakeBrowser, tab } from './helpers/fake-browser.js';
import { assertInvariants, snapshot } from './helpers/invariants.js';

function planSetFor(fake, overrides = {}) {
  const settings = normalizeSettings(overrides);
  const groups = fake.groups.map((g) => ({ ...g }));
  const groupOfTab = new Map(fake.tabs.map((t) => [t.id, t.groupId]));
  const result = plan({ windowId: 1, tabs: fake.tabs, groups, settings });
  return { result, groupOfTab };
}

describe('apply', () => {
  it('creates a group and names it once', async () => {
    const fake = createFakeBrowser({
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    const { result, groupOfTab } = planSetFor(fake);
    const before = snapshot(fake);
    const report = await apply(result, fake.api, groupOfTab);
    assertInvariants(before, fake, result, fake.calls, report);

    expect(report.errors).toEqual([]);
    expect(report.created).toHaveLength(1);
    expect(fake.groups).toHaveLength(1);
    expect(fake.groups[0].title).toBe('github.com');
    expect(fake.groups[0].color).toBe(result.plans[0].color);
    expect(fake.tabs.every((t) => t.groupId === fake.groups[0].id)).toBe(true);

    const updates = fake.calls.filter((c) => c.fn === 'update');
    expect(updates).toHaveLength(1);
  });

  it('joins an existing group without touching its appearance', async () => {
    const fake = createFakeBrowser({
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b'), tab(3, 'https://github.com/c', { groupId: 5 })],
      groups: [{ id: 5, windowId: 1, title: 'github.com', color: 'purple', collapsed: false }],
    });
    const { result, groupOfTab } = planSetFor(fake);
    const before = snapshot(fake);
    const report = await apply(result, fake.api, groupOfTab);
    assertInvariants(before, fake, result, fake.calls, report);

    expect(report.created).toHaveLength(0);
    expect(report.joined).toHaveLength(1);
    expect(fake.calls.filter((c) => c.fn === 'update')).toHaveLength(0);
    expect(fake.groups[0].color).toBe('purple');
    expect(fake.tabs.every((t) => t.groupId === 5)).toBe(true);
  });

  it('does nothing when every tab is already in place', async () => {
    const fake = createFakeBrowser({
      tabs: [tab(1, 'https://github.com/a', { groupId: 5 }), tab(2, 'https://github.com/b', { groupId: 5 })],
      groups: [{ id: 5, windowId: 1, title: 'github.com', color: 'blue', collapsed: false }],
    });
    const { result, groupOfTab } = planSetFor(fake);
    const report = await apply(result, fake.api, groupOfTab);
    expect(report.created).toEqual([]);
    expect(report.joined).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it('reports a failing group call and keeps going', async () => {
    const fake = createFakeBrowser({
      tabs: [tab(1, 'https://github.com/a'), tab(2, 'https://github.com/b')],
    });
    const original = fake.api.tabs.group;
    let first = true;
    fake.api.tabs.group = async (options) => {
      if (first) {
        first = false;
        throw new Error('group exploded');
      }
      return original(options);
    };
    const { result, groupOfTab } = planSetFor(fake);
    const report = await apply(result, fake.api, groupOfTab);
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0].message).toContain('exploded');
  });

  it('ungroups an off-site fresh tab before grouping anything', async () => {
    const fake = createFakeBrowser({
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 7 }),
        tab(2, 'https://github.com/b', { groupId: 7 }),
        tab(3, 'https://example.com/x', { groupId: 7 }),
      ],
      groups: [{ id: 7, windowId: 1, title: 'github.com', color: 'blue', collapsed: false }],
    });
    const settings = normalizeSettings({});
    const groups = fake.groups.map((g) => ({ ...g }));
    const groupOfTab = new Map(fake.tabs.map((t) => [t.id, t.groupId]));
    const result = plan({
      windowId: 1,
      tabs: fake.tabs,
      groups,
      settings,
      mode: 'auto',
      freshTabs: new Set([3]),
    });
    expect(result.leaves).toHaveLength(1);

    const before = snapshot(fake);
    const report = await apply(result, fake.api, groupOfTab);
    assertInvariants(before, fake, result, fake.calls, report);

    expect(report.errors).toEqual([]);
    expect(report.left).toHaveLength(1);
    expect(fake.tabs.find((t) => t.id === 3).groupId).toBe(-1);
    expect(fake.calls.filter((c) => c.fn === 'ungroup')).toHaveLength(1);
  });
});
