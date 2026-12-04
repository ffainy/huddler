/**
 * Minimal in-memory stand-in for the parts of the WebExtension API Huddler uses.
 * Grouping rules: tabs keep their order; empty groups disappear on ungroup.
 */
function createEvent() {
  const listeners = [];
  return {
    addListener(fn) { listeners.push(fn); },
    removeListener(fn) {
      const at = listeners.indexOf(fn);
      if (at !== -1) listeners.splice(at, 1);
    },
    fire(...args) { for (const fn of listeners.slice()) fn(...args); },
    get size() { return listeners.length; },
  };
}

export function createFakeBrowser(initial = {}) {
  let nextGroupId = 1;
  const storageDelay = Number(initial.storageDelay) || 0;
  let focusedWindowId = typeof initial.focusedWindowId === 'number' ? initial.focusedWindowId : 1;
  const tabs = (initial.tabs || []).map((tab, index) => ({ ...tab, index }));
  const groups = (initial.groups || []).map((group) => ({ ...group }));
  const store = { ...(initial.storage || {}) };
  const calls = [];
  const events = {
    created: createEvent(),
    updated: createEvent(),
    moved: createEvent(),
    attached: createEvent(),
    detached: createEvent(),
    activated: createEvent(),
    removed: createEvent(),
    windowRemoved: createEvent(),
    focusChanged: createEvent(),
    storageChanged: createEvent(),
    message: createEvent(),
  };
  function emit(name, ...args) {
    if (!events[name]) throw new Error('unknown event ' + name);
    events[name].fire(...args);
  }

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
      local: {
        async get(key) {
          if (storageDelay) await new Promise((resolve) => setTimeout(resolve, storageDelay));
          if (typeof key === 'string') return key in store ? { [key]: store[key] } : {};
          return { ...store };
        },
        async set(values) {
          const changes = {};
          for (const [key, value] of Object.entries(values)) {
            changes[key] = { oldValue: store[key], newValue: value };
            store[key] = value;
          }
          events.storageChanged.fire(changes, 'local');
        },
      },
      onChanged: events.storageChanged,
    },
    runtime: {
      getManifest: () => ({ version: '0.1.0' }),
      onMessage: events.message,
    },
    i18n: {
      getUILanguage() {
        return initial.uiLanguage || 'en-US';
      },
    },
    windows: {
      async getLastFocused() {
        return { id: focusedWindowId };
      },
      onRemoved: events.windowRemoved,
      onFocusChanged: events.focusChanged,
    },
  };

  api.tabs.onCreated = events.created;
  api.tabs.onUpdated = events.updated;
  api.tabs.onMoved = events.moved;
  api.tabs.onAttached = events.attached;
  api.tabs.onDetached = events.detached;
  api.tabs.onActivated = events.activated;
  api.tabs.onRemoved = events.removed;

  function focusWindow(windowId) {
    focusedWindowId = windowId;
    emit('focusChanged', windowId);
  }

  return { api, tabs, groups, calls, store, events, emit, focusWindow };
}

export function tab(id, url, extra = {}) {
  return { id, url, windowId: 1, pinned: false, groupId: -1, ...extra };
}
