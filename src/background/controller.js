import { normalizeSettings } from '../core/settings.js';
import { detectCapabilities, unsupportedReason } from '../core/capability.js';
import { reconcile } from '../core/reconcile.js';
import { dissolveSingletonGroups } from '../core/cleanup.js';
import { plan, summarize } from '../core/planner.js';
import { stripWww } from '../util/domain.js';
import { log, warn } from '../util/log.js';

const SETTINGS_KEY = 'settings';
// A tab created this recently is still "the browser's new tab", not a tab the
// user deliberately dragged into a group.
const FRESH_TAB_MS = 15000;
// The browser may only attach a new tab to its opener's group after the
// debounce run; check once more while the tab is still fresh.
const FRESH_RECHECK_MS = 1500;

async function snapshot(api, windowId) {
  const tabs = await api.tabs.query({ windowId });
  const groups = await api.tabGroups.query({ windowId });
  return { tabs, groups };
}

export function createController(api) {
  let settings = normalizeSettings(null);
  const lastSignature = new Map();
  const timers = new Map();
  const recheckTimers = new Map();
  const freshTabs = new Map();
  let applying = false;

  function resolveUiLanguage() {
    try {
      if (!api.i18n || typeof api.i18n.getUILanguage !== 'function') return '';
      return String(api.i18n.getUILanguage() || '');
    } catch {
      return '';
    }
  }

  function normalizeWithUiLanguage(value) {
    const next = normalizeSettings(value);
    const uiLanguage = resolveUiLanguage();
    if (uiLanguage) next.meta.uiLanguage = uiLanguage;
    return next;
  }

  async function load() {
    const stored = await api.storage.local.get(SETTINGS_KEY);
    const raw = stored && stored[SETTINGS_KEY];
    settings = normalizeWithUiLanguage(raw);
    if (!raw) {
      settings.meta.installedAt = Date.now();
      await api.storage.local.set({ [SETTINGS_KEY]: settings });
    }
    return settings;
  }

  let readyPromise = null;

  /**
   * Starts the settings load once and shares it with every listener.
   * MV3 event pages are woken by the event itself, so listeners must be
   * registered before the first await; their callbacks wait here instead.
   */
  function ensureReady() {
    if (!readyPromise) readyPromise = load();
    return readyPromise;
  }

  function whenReady(fn) {
    return (...args) => {
      ensureReady()
        .then(() => fn(...args))
        .catch((error) => warn('listener failed', error));
    };
  }

  function schedule(windowId, mode, delay) {
    if (typeof windowId !== 'number') return;
    const previous = timers.get(windowId);
    if (previous) clearTimeout(previous);
    const wait = typeof delay === 'number' ? delay : settings.general.debounceMs;
    timers.set(windowId, setTimeout(() => {
      timers.delete(windowId);
      run(windowId, mode || 'auto');
    }, wait));
  }

  function scheduleRecheck(windowId) {
    if (!shouldAutoRun() || typeof windowId !== 'number') return;
    const previous = recheckTimers.get(windowId);
    if (previous) clearTimeout(previous);
    recheckTimers.set(windowId, setTimeout(() => {
      recheckTimers.delete(windowId);
      run(windowId, 'auto');
    }, FRESH_RECHECK_MS));
  }

  /**
   * Auto runs are window-scoped by default: a background window is tidied
   * only after the user switches to it. scope=all restores the old
   * every-window behaviour. Manual huddles bypass this on purpose.
   */
  function maybeSchedule(windowId, mode, delay) {
    if (!shouldAutoRun() || typeof windowId !== 'number') return;
    if (settings.general.scope === 'all') {
      schedule(windowId, mode, delay);
      return;
    }
    currentWindowId().then((focused) => {
      if (!shouldAutoRun()) return;
      if (settings.general.scope === 'all' || focused === windowId) {
        schedule(windowId, mode, delay);
      }
    });
  }

  async function run(windowId, mode) {
    if (applying) {
      schedule(windowId, mode, 250);
      return null;
    }
    applying = true;
    const now = Date.now();
    for (const [id, at] of freshTabs) {
      if (now - at > FRESH_TAB_MS) freshTabs.delete(id);
    }
    try {
      const result = await reconcile({
        windowId,
        api,
        settings,
        lastSignature: lastSignature.get(windowId) || '',
        mode,
        freshTabs: mode === 'auto' ? freshTabs : null,
      });
      if (result.report && result.report.errors.length) {
        lastSignature.delete(windowId);
        warn('apply errors', result.report.errors);
      } else {
        lastSignature.set(windowId, result.planSet.signature);
      }
      if (mode === 'auto' && settings.general.dissolveSingletons) {
        try {
          const cleanup = await dissolveSingletonGroups({ windowId, api });
          if (cleanup.errors.length) warn('dissolve errors', cleanup.errors);
          if (cleanup.ungrouped.length) lastSignature.delete(windowId);
          result.cleanup = cleanup;
        } catch (error) {
          warn('dissolve failed', error);
        }
      }
      return result;
    } catch (error) {
      warn('reconcile failed', error);
      return null;
    } finally {
      applying = false;
    }
  }

  function shouldAutoRun() {
    return settings.general.autoGroup;
  }

  function hasActiveTitleKeywordRule() {
    const rules = settings.rules && settings.rules.custom;
    return Array.isArray(rules) && rules.some(
      (rule) => rule && rule.enabled !== false
        && rule.match && Array.isArray(rule.match.titleKeywords)
        && rule.match.titleKeywords.length > 0,
    );
  }

  function onTabChanged(tab) {
    if (!shouldAutoRun()) return;
    if (!tab || tab.incognito || typeof tab.windowId !== 'number') return;
    maybeSchedule(tab.windowId, 'auto');
  }

  function register() {
    api.tabs.onCreated.addListener(whenReady((tab) => {
      if (!tab || tab.incognito) return;
      if (typeof tab.id === 'number') freshTabs.set(tab.id, Date.now());
      if (!settings.general.triggers.created) return;
      onTabChanged(tab);
      scheduleRecheck(tab.windowId);
    }));
    api.tabs.onUpdated.addListener(whenReady((tabId, changeInfo, tab) => {
      if (!changeInfo || !settings.general.triggers.updated) return;
      const urlChanged = Boolean(changeInfo.url);
      const titleChanged = Boolean(changeInfo.title) && hasActiveTitleKeywordRule();
      if (!urlChanged && !titleChanged) return;
      onTabChanged(tab);
    }));
    api.tabs.onActivated.addListener(whenReady((info) => {
      if (!shouldAutoRun() || !settings.general.triggers.activated) return;
      maybeSchedule(info && info.windowId, 'auto');
    }));
    api.tabs.onMoved.addListener(whenReady((tabId, info) => {
      if (!shouldAutoRun() || !settings.general.triggers.moved) return;
      maybeSchedule(info && info.windowId, 'auto');
    }));
    api.tabs.onAttached.addListener(whenReady((tabId, info) => {
      if (!shouldAutoRun()) return;
      maybeSchedule(info && info.newWindowId, 'auto');
    }));
    api.tabs.onDetached.addListener(whenReady((tabId, info) => {
      if (!shouldAutoRun()) return;
      maybeSchedule(info && info.oldWindowId, 'auto');
    }));
    api.tabs.onRemoved.addListener(whenReady((tabId, info) => {
      freshTabs.delete(tabId);
      if (!shouldAutoRun() || !settings.general.dissolveSingletons) return;
      if (info && info.isWindowClosing) return;
      maybeSchedule(info && info.windowId, 'auto');
    }));
    api.windows.onFocusChanged.addListener(whenReady((windowId) => {
      if (!shouldAutoRun() || settings.general.scope !== 'window') return;
      if (typeof windowId !== 'number' || windowId < 0) return;
      schedule(windowId, 'auto');
    }));
    api.windows.onRemoved.addListener(whenReady((windowId) => {
      lastSignature.delete(windowId);
      const timer = timers.get(windowId);
      if (timer) clearTimeout(timer);
      timers.delete(windowId);
      const recheck = recheckTimers.get(windowId);
      if (recheck) clearTimeout(recheck);
      recheckTimers.delete(windowId);
    }));
    api.storage.onChanged.addListener(whenReady((changes, area) => {
      if (area !== 'local' || !changes || !changes[SETTINGS_KEY]) return;
      // Use the change record for the previous state, not the live settings:
      // on a cold event page the wake-up change can land before the initial
      // load finishes, leaving the live settings already at the new value.
      const previous = normalizeWithUiLanguage(changes[SETTINGS_KEY].oldValue);
      const wasAuto = previous.general.autoGroup;
      const wasDissolve = previous.general.dissolveSingletons;
      const wasBrowserPages = previous.rules.browserPages.enabled;
      settings = normalizeWithUiLanguage(changes[SETTINGS_KEY].newValue);
      lastSignature.clear();
      log('settings updated');
      const becameDissolve = !wasDissolve && settings.general.dissolveSingletons && settings.general.autoGroup;
      const becameBrowserPages = !wasBrowserPages && settings.rules.browserPages.enabled && settings.general.autoGroup;
      if ((!wasAuto && settings.general.autoGroup) || becameDissolve || becameBrowserPages) {
        currentWindowId().then((windowId) => {
          if (typeof windowId === 'number') schedule(windowId, 'auto', 300);
        });
      }
    }));

    api.runtime.onMessage.addListener((message, sender, sendResponse) => {
      handleMessage(message).then(
        (value) => sendResponse(value),
        (error) => sendResponse({ error: error && error.message ? error.message : String(error) }),
      );
      return true;
    });

    log('registered');
  }

  async function currentWindowId(fallback) {
    if (typeof fallback === 'number') return fallback;
    try {
      const win = await api.windows.getLastFocused({ windowTypes: ['normal'] });
      return win && typeof win.id === 'number' ? win.id : undefined;
    } catch {
      return undefined;
    }
  }

  async function readState(windowId) {
    const { tabs, groups } = await snapshot(api, windowId);
    const mode = settings.general.autoGroup ? 'auto' : 'manual';
    const planned = plan({ windowId, tabs, groups, settings, mode, freshTabs: mode === 'auto' ? freshTabs : null });
    const preview = summarize(planned);
    if (!settings.general.autoGroup) {
      // Manual mode does not add a lone tab to an existing same-site group
      // (ADR-005 keeps Huddle now on pairs). Tell the user that auto mode
      // would, so an empty preview is not mistaken for "nothing to do".
      const auto = plan({ windowId, tabs, groups, settings, mode: 'auto', freshTabs });
      const signatureOf = (p) => p.key + ':' + p.tabIds.join('.');
      const manualKeys = new Set(planned.plans.map(signatureOf));
      const autoOnly = auto.plans.filter((p) => !manualKeys.has(signatureOf(p)));
      preview.autoOnly = {
        count: autoOnly.length,
        tabCount: autoOnly.reduce((total, p) => total + p.tabIds.length, 0),
      };
    } else {
      preview.autoOnly = { count: 0, tabCount: 0 };
    }
    const ungrouped = tabs.filter((t) => typeof t.groupId !== 'number' || t.groupId === -1).length;
    const visibleGroupIds = new Set(
      tabs
        .map((t) => t.groupId)
        .filter((id) => typeof id === 'number' && id !== -1),
    );
    const visibleGroupCount = groups.filter((g) => visibleGroupIds.has(g.id)).length;
    return {
      windowId,
      tabCount: tabs.length,
      groupCount: visibleGroupCount,
      ungroupedCount: ungrouped,
      preview,
      capabilities: detectCapabilities(api),
      settings,
    };
  }

  async function handleMessage(message) {
    await ensureReady();
    const type = message && message.type;
    const caps = detectCapabilities(api);
    const unsupported = unsupportedReason(caps);

    if (type === 'ping') return { ok: true, version: api.runtime.getManifest().version };

    if (type === 'get-settings') return { settings };

    if (type === 'save-settings') {
      const wasAuto = settings.general.autoGroup;
      const wasDissolve = settings.general.dissolveSingletons;
      const wasBrowserPages = settings.rules.browserPages.enabled;
      settings = normalizeWithUiLanguage(message.settings);
      await api.storage.local.set({ [SETTINGS_KEY]: settings });
      const becameDissolve = !wasDissolve && settings.general.dissolveSingletons && settings.general.autoGroup;
      const becameBrowserPages = !wasBrowserPages && settings.rules.browserPages.enabled && settings.general.autoGroup;
      if ((!wasAuto && settings.general.autoGroup) || becameDissolve || becameBrowserPages) {
        const windowId = await currentWindowId(message.windowId);
        if (typeof windowId === 'number') schedule(windowId, 'auto', 300);
      }
      return { settings };
    }

    if (type === 'exclude-host') {
      const host = String(message.host || '').trim().toLowerCase();
      if (host && !settings.rules.excludedDomains.some((entry) => String(entry || '').trim().toLowerCase() === host)) {
        settings.rules.excludedDomains = settings.rules.excludedDomains.concat(host);
        lastSignature.clear();
        await api.storage.local.set({ [SETTINGS_KEY]: settings });
      }
      return { settings };
    }

    if (type === 'include-host') {
      const host = String(message.host || '').trim().toLowerCase();
      if (host) {
        const bare = stripWww(host);
        const variants = new Set([host, bare, 'www.' + bare]);
        settings.rules.excludedDomains = settings.rules.excludedDomains.filter(
          (entry) => !variants.has(String(entry || '').trim().toLowerCase()),
        );
        lastSignature.clear();
        await api.storage.local.set({ [SETTINGS_KEY]: settings });
      }
      return { settings };
    }

    if (type === 'get-state') {
      const windowId = await currentWindowId(message.windowId);
      if (typeof windowId !== 'number') return { error: 'no-window', unsupported };
      const state = await readState(windowId);
      return { ...state, unsupported };
    }

    if (type === 'preview') {
      const windowId = await currentWindowId(message.windowId);
      if (typeof windowId !== 'number') return { error: 'no-window', unsupported };
      const state = await readState(windowId);
      return { preview: state.preview, unsupported };
    }

    if (type === 'huddle') {
      const windowId = await currentWindowId(message.windowId);
      if (typeof windowId !== 'number') return { error: 'no-window', unsupported };
      if (unsupported) return { error: unsupported, unsupported };
      const result = await run(windowId, 'manual');
      if (!result) return { error: 'run-failed', unsupported };
      return {
        preview: summarize(result.planSet),
        report: result.report,
        unchanged: result.unchanged,
        unsupported,
      };
    }

    return { error: 'unknown-message' };
  }

  return { load, ready: ensureReady, register, run, schedule, getSettings: () => settings, handleMessage };
}
