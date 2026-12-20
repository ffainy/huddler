import { describe, expect, it } from 'vitest';
import { dissolveSingletonGroups } from '../src/core/cleanup.js';
import { createFakeBrowser, tab } from './helpers/fake-browser.js';

describe('dissolveSingletonGroups', () => {
  it('ungroups a group left with one tab', async () => {
    const fake = createFakeBrowser({
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 5 }),
        tab(2, 'https://github.com/b'),
      ],
      groups: [{ id: 5, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    const report = await dissolveSingletonGroups({ windowId: 1, api: fake.api });
    expect(report.ungrouped).toEqual([{ groupId: 5, tabIds: [1] }]);
    expect(report.errors).toEqual([]);
    expect(fake.calls).toEqual([{ fn: 'ungroup', tabIds: [1] }]);
    expect(fake.groups).toHaveLength(0);
    expect(fake.tabs[0].groupId).toBe(-1);
  });

  it('leaves groups with two or more tabs alone', async () => {
    const fake = createFakeBrowser({
      tabs: [
        tab(1, 'https://github.com/a', { groupId: 5 }),
        tab(2, 'https://github.com/b', { groupId: 5 }),
      ],
      groups: [{ id: 5, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    const report = await dissolveSingletonGroups({ windowId: 1, api: fake.api });
    expect(report.ungrouped).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it('reports when ungrouping is unsupported', async () => {
    const fake = createFakeBrowser({
      tabs: [tab(1, 'https://github.com/a', { groupId: 5 })],
      groups: [{ id: 5, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    fake.api.tabs.ungroup = undefined;
    const report = await dissolveSingletonGroups({ windowId: 1, api: fake.api });
    expect(report.unsupported).toBe(true);
    expect(report.ungrouped).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it('skips singleton groups in incognito windows', async () => {
    const fake = createFakeBrowser({
      tabs: [tab(1, 'https://github.com/a', { groupId: 5, incognito: true })],
      groups: [{ id: 5, windowId: 1, title: 'github.com', color: 'blue' }],
    });
    const report = await dissolveSingletonGroups({ windowId: 1, api: fake.api });
    expect(report.ungrouped).toEqual([]);
    expect(fake.calls).toEqual([]);
    expect(fake.tabs[0].groupId).toBe(5);
  });
});
