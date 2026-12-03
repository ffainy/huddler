/**
 * Minimal in-memory stand-in for the parts of the WebExtension API Huddler uses.
 * Grouping rules: tabs keep their order; empty groups disappear on ungroup.
 */
export function createFakeBrowser(initial = {}) {
  let nextGroupId = 1;
  const tabs = (initial.tabs || []).map((tab, index) => ({ ...tab, index }));
  const groups = (initial.groups || []).map((group) => ({ ...group }));
  const calls = [];

  function findTab(id) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) throw new Error('unknown tab ' + id);
    return tab;
  }

  function pruneEmptyGroups() {
    for (let i = groups.length - 1; i >= 0; i -= 1) {
      const group = groups[i];
      if (!tabs.some((t) => t.groupId === group.id)) groups.splice(i, 1);
    }
  }

  const api = {
    tabs: {
      async query(query) {
        const windowId = query && typeof query.windowId === 'number' ? query.windowId : undefined;
        return tabs
          .filter((t) => windowId === undefined || t.windowId === windowId)
          .sort((a, b) => a.index - b.index)
          .map((t) => ({ ...t }));
      },
      async group(options) {
        calls.push({ fn: 'group', options });
        let target = options.groupId;
        if (target === undefined) {
          target = nextGroupId;
          nextGroupId += 1;
          const windowId = options.createProperties && options.createProperties.windowId;
          groups.push({ id: target, windowId, title: '', color: 'grey', collapsed: false });
        }
        for (const id of options.tabIds) findTab(id).groupId = target;
        return target;
      },
      async ungroup(tabIds) {
        calls.push({ fn: 'ungroup', tabIds });
        for (const id of tabIds) findTab(id).groupId = -1;
        pruneEmptyGroups();
      },
    },
    tabGroups: {
      async query(query) {
        const windowId = query && typeof query.windowId === 'number' ? query.windowId : undefined;
        return groups.filter((g) => windowId === undefined || g.windowId === windowId).map((g) => ({ ...g }));
      },
      async update(groupId, props) {
        calls.push({ fn: 'update', groupId, props });
        const group = groups.find((g) => g.id === groupId);
        if (!group) throw new Error('unknown group ' + groupId);
        Object.assign(group, props);
        return { ...group };
      },
    },
    storage: {
      async get() {
        return {};
      },
      async set() {},
    },
    runtime: {
      getManifest: () => ({ version: '0.1.0' }),
      onMessage: { addListener() {} },
    },
    windows: {
      async getLastFocused() {
        return { id: 1 };
      },
      onRemoved: { addListener() {} },
    },
  };

  return { api, tabs, groups, calls };
}

export function tab(id, url, extra = {}) {
  return { id, url, windowId: 1, pinned: false, groupId: -1, ...extra };
}
