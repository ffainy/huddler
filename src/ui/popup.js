import { api } from '../util/browser.js';
import { initI18n, t } from './i18n.js';
import { icon } from './icons.js';
import { applyTheme, readSettings, watchSystemTheme } from './appearance.js';

const byId = (id) => document.getElementById(id);

let settings = null;
let state = null;
let previewOpen = false;

async function send(message) {
  try {
    return await api.runtime.sendMessage(message);
  } catch (error) {
    return { error: error && error.message ? error.message : String(error) };
  }
}

function setHero(title, hint) {
  byId('hero-title').textContent = title;
  byId('hero-hint').textContent = hint;
}

function dot(color) {
  const span = document.createElement('span');
  span.className = 'preview-dot';
  span.style.background = 'var(--group-' + color + ')';
  return span;
}

function renderPreview(preview) {
  const list = byId('preview-list');
  list.textContent = '';
  const items = [
    ...preview.creates.map((item) => ({ ...item, kind: 'create' })),
    ...preview.joins.map((item) => ({ ...item, kind: 'join' })),
  ];
  byId('preview-empty').hidden = items.length > 0;
  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'preview-item';
    const name = document.createElement('span');
    name.className = 'preview-name';
    name.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'preview-meta';
    meta.textContent = t('popup.' + item.kind, { count: item.count });
    li.append(dot(item.color), name, meta);
    list.append(li);
  }
  byId('preview').hidden = !previewOpen;
  byId('preview-toggle').textContent = t(previewOpen ? 'popup.hidePreview' : 'popup.preview');
}

function render() {
  if (!state || !state.preview) return;
  const preview = state.preview;
  const groups = preview.creates.length + preview.joins.length;
  byId('counts').textContent = t('popup.counts', { tabs: state.tabCount, groups: state.groupCount });

  const huddle = byId('huddle');
  huddle.disabled = false;
  byId('preview-toggle').disabled = false;
  byId('banner').hidden = true;

  if (state.unsupported) {
    setHero(t('popup.unsupported'), t('popup.unsupportedHint'));
    huddle.disabled = true;
    byId('preview-toggle').disabled = true;
  } else if (groups === 0 && preview.candidateCount === 0) {
    setHero(t('popup.doneTitle'), t('popup.doneHint'));
    huddle.disabled = true;
  } else if (groups === 0) {
    setHero(t('popup.few'), t('popup.fewHint'));
    huddle.disabled = true;
  } else {
    setHero(t('popup.readyTitle', { count: groups }), t('popup.readyHint'));
  }
  renderPreview(preview);
}

async function refresh() {
  const next = await send({ type: 'get-state' });
  if (next && next.error && next.error !== 'unknown-message') {
    setHero(t('popup.error'), '');
    return;
  }
  state = next;
  render();
}

async function initDontGroup() {
  const button = byId('dont-group');
  const tabs = await api.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  let host = '';
  try {
    const url = new URL(tab.url || tab.pendingUrl || '');
    if (url.protocol === 'http:' || url.protocol === 'https:') host = url.hostname.toLowerCase();
  } catch {
    host = '';
  }
  if (!host) {
    button.hidden = true;
    return;
  }
  const excluded = settings.rules.excludedDomains.some(
    (entry) => entry === host || host.endsWith('.' + entry.replace(/^\*\./, '')),
  );
  button.textContent = t(excluded ? 'popup.excluded' : 'popup.dontGroup');
  button.disabled = excluded;
  button.addEventListener('click', async () => {
    button.disabled = true;
    const result = await send({ type: 'exclude-host', host });
    if (result && result.settings) {
      settings = result.settings;
      button.textContent = t('popup.excluded');
      await refresh();
    }
  });
}

async function init() {
  settings = await readSettings();
  applyTheme(settings.appearance.theme);
  watchSystemTheme(() => settings.appearance.theme);
  await initI18n(settings.appearance.language);

  byId('open-settings').innerHTML = icon('gear');
  byId('version').textContent = 'v' + api.runtime.getManifest().version;

  byId('open-settings').addEventListener('click', () => api.runtime.openOptionsPage());
  byId('huddle').addEventListener('click', async () => {
    byId('huddle').disabled = true;
    byId('huddle').textContent = t('popup.huddling');
    const result = await send({ type: 'huddle' });
    byId('huddle').textContent = t('popup.huddle');
    await refresh();
    if (result && result.report && result.report.errors.length) {
      byId('banner').textContent = t('popup.error');
      byId('banner').hidden = false;
    }
  });
  byId('preview-toggle').addEventListener('click', () => {
    previewOpen = !previewOpen;
    renderPreview(state.preview);
  });

  await refresh();
  await initDontGroup();
}

init();
