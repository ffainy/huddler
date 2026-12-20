import { api } from '../util/browser.js';
import { initI18n, t, applyStatic, currentLanguage } from './i18n.js';
import { applyIcons } from './icons.js';
import { readSettings, writeSettings, applyTheme, watchSystemTheme } from './appearance.js';
import { matchesExcludedDomain, stripWww } from '../util/domain.js';

function send(message) {
  return api.runtime.sendMessage(message).catch((error) => ({ error: String(error && error.message || error) }));
}

function yes(value) {
  return value === true;
}

function renderPreviewSection(plans) {
  const list = document.getElementById('preview-list');
  const empty = document.getElementById('preview-empty');
  list.textContent = '';
  if (!plans.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  for (const item of plans) {
    const li = document.createElement('li');
    li.className = 'preview-item';
    const dot = document.createElement('span');
    dot.className = 'preview-dot color-' + (item.color || 'grey');
    const text = document.createElement('span');
    text.className = 'preview-text';
    const name = document.createElement('span');
    name.className = 'preview-name';
    name.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'preview-meta';
    meta.textContent = t(item.create ? 'popup_create' : 'popup_join', { count: item.tabIds.length });
    text.append(name, meta);
    li.append(dot, text);
    list.append(li);
  }
}

async function initPopup() {
  let settings = await readSettings();
  await initI18n(settings.appearance.language);
  applyIcons(document);
  applyStatic(document);
  applyTheme(settings.appearance.theme);
  watchSystemTheme(() => settings.appearance.theme);

  document.getElementById('versionBadge').textContent = 'v' + api.runtime.getManifest().version;

  const statusTitle = document.getElementById('status-title');
  const statusHint = document.getElementById('status-hint');
  const huddleButton = document.getElementById('huddle');
  const previewButton = document.getElementById('preview-toggle');
  const previewSection = document.getElementById('preview-section');
  const banner = document.getElementById('banner');
  const counts = document.getElementById('counts');
  const blockToggle = document.getElementById('block-site');
  const siteHint = document.getElementById('site-hint');
  const siteRow = document.getElementById('site-row');

  let state = null;
  let currentHost = '';
  let busy = false;

  function hidePreview() {
    previewButton.hidden = true;
    previewSection.hidden = true;
    previewButton.setAttribute('aria-expanded', 'false');
    previewButton.textContent = t('popup_preview');
  }

  function showBanner(text) {
    banner.textContent = text;
    banner.hidden = !text;
  }

  function setBusy(value) {
    busy = value;
    huddleButton.disabled = value || !(state && state.preview && state.preview.hasWork);
    huddleButton.textContent = t(value ? 'popup_huddling' : 'popup_huddle');
  }

  function render() {
    if (!state || state.error) {
      statusTitle.textContent = t('popup_unsupported');
      statusHint.textContent = t('popup_unsupportedHint');
      huddleButton.disabled = true;
      previewButton.hidden = true;
      return;
    }

    if (state.unsupported) {
      statusTitle.textContent = t('popup_unsupported');
      statusHint.textContent = t('popup_unsupportedHint');
      huddleButton.disabled = true;
      previewButton.hidden = true;
      return;
    }

    const preview = state.preview || { plans: [], hasWork: false, candidateCount: 0, skipped: {} };
    const plans = Array.isArray(preview.plans) ? preview.plans : [];
    renderPreviewSection(plans);

    if (preview.hasWork && plans.length > 0) {
      statusTitle.textContent = t('popup_readyTitle', { count: plans.length });
      statusHint.textContent = t('popup_readyHint');
      previewButton.hidden = false;
    } else if (preview.autoOnly && preview.autoOnly.tabCount > 0) {
      statusTitle.textContent = t('popup_autoOnlyTitle', { count: preview.autoOnly.tabCount });
      statusHint.textContent = t('popup_autoOnlyHint');
      hidePreview();
    } else if ((state.groupCount || 0) > 0) {
      statusTitle.textContent = t('popup_doneTitle');
      statusHint.textContent = t('popup_doneHint');
      hidePreview();
    } else {
      statusTitle.textContent = t('popup_few');
      statusHint.textContent = t('popup_fewHint');
      hidePreview();
    }

    counts.textContent = t((state.groupCount || 0) === 1 ? 'popup_countsOne' : 'popup_counts', { tabs: state.tabCount || 0, groups: state.groupCount || 0 });
    setBusy(busy);
  }

  async function refresh() {
    state = await send({ type: 'get-state' });
    render();
    await refreshSite();
  }

  async function activeHost() {
    try {
      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      const tab = Array.isArray(tabs) ? tabs[0] : null;
      if (!tab || !/^https?:/i.test(tab.url || '')) return '';
      return new URL(tab.url).hostname.toLowerCase();
    } catch {
      return '';
    }
  }

  function preferredHost(rawHost) {
    return settings.grouping.stripWww ? stripWww(rawHost) : rawHost;
  }

  async function refreshSite() {
    currentHost = await activeHost();
    if (!currentHost) {
      siteRow.hidden = true;
      return;
    }
    siteRow.hidden = false;
    const excluded =
      matchesExcludedDomain(currentHost, settings.rules.excludedDomains) ||
      matchesExcludedDomain(stripWww(currentHost), settings.rules.excludedDomains);
    blockToggle.checked = excluded;
    siteHint.textContent = excluded ? t('popup_siteExcluded') : preferredHost(currentHost);
  }

  huddleButton.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    showBanner('');
    const result = await send({ type: 'huddle' });
    if (result && result.error) showBanner(t('popup_error'));
    if (result && result.settings) settings = result.settings;
    await refresh();
    busy = false;
    render();
  });

  previewButton.addEventListener('click', () => {
    const next = previewSection.hidden;
    previewSection.hidden = !next;
    previewButton.setAttribute('aria-expanded', String(next));
    previewButton.textContent = t(next ? 'popup_hidePreview' : 'popup_preview');
  });

  blockToggle.addEventListener('change', async () => {
    if (!currentHost) return;
    const targetHost = blockToggle.checked ? preferredHost(currentHost) : currentHost;
    const result = await send({ type: blockToggle.checked ? 'exclude-host' : 'include-host', host: targetHost });
    if (result && result.settings) settings = result.settings;
    siteHint.textContent = blockToggle.checked ? t('popup_siteExcluded') : preferredHost(currentHost);
    await refresh();
  });

  const themeButtons = [...document.querySelectorAll('.theme-btn')];
  function renderThemeState() {
    const mode = settings.appearance.theme;
    themeButtons.forEach((button) => {
      const active = button.dataset.themeValue === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-checked', String(active));
      button.tabIndex = active ? 0 : -1;
    });
  }

  function moveThemeFocus(event, index) {
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % themeButtons.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + themeButtons.length) % themeButtons.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = themeButtons.length - 1;
    if (next === null) return;
    event.preventDefault();
    themeButtons[next].focus();
    themeButtons[next].click();
  }

  themeButtons.forEach((button, index) => {
    button.addEventListener('click', async () => {
      const value = button.dataset.themeValue;
      settings.appearance.theme = value;
      applyTheme(value);
      renderThemeState();
      await writeSettings(settings);
    });
    button.addEventListener('keydown', (event) => moveThemeFocus(event, index));
  });

  renderThemeState();

  document.getElementById('open-settings').addEventListener('click', () => {
    api.runtime.openOptionsPage();
  });

  await refresh();
}

document.addEventListener('DOMContentLoaded', initPopup);
