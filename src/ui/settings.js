import { api } from '../util/browser.js';
import { initI18n, t, applyStatic } from './i18n.js';
import { icon, applyIcons } from './icons.js';
import { readSettings, writeSettings, applyTheme, watchSystemTheme } from './appearance.js';
import { detectCapabilities } from '../core/capability.js';

const TAB_META = [
  { id: 'general', key: 'settings.general', icon: 'sliders' },
  { id: 'grouping', key: 'settings.grouping', icon: 'layers' },
  { id: 'rules', key: 'settings.rules', icon: 'tag' },
  { id: 'appearance', key: 'settings.appearance', icon: 'palette' },
  { id: 'about', key: 'settings.about', icon: 'info' },
];

const COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

let saved = null;
let draft = null;
let activeTab = 'general';
let busy = false;

const clone = (value) => JSON.parse(JSON.stringify(value));

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === 'string') node.textContent = text;
  return node;
}

function iconSpan(name) {
  const span = h('span', 'section-icon');
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = icon(name, 16);
  return span;
}

function sectionBody(iconName, titleKey, children) {
  const section = h('section', 'section-body');
  const title = h('div', 'section-title');
  title.append(iconSpan(iconName), h('span', '', t(titleKey)));
  section.append(title);
  for (const child of children) if (child) section.append(child);
  return section;
}

function settingRow(labelKey, hintKey, control, extraClass) {
  const row = h('div', 'setting-row' + (extraClass ? ' ' + extraClass : ''));
  const label = h('span', 'setting-label');
  label.append(h('span', 'label-main', t(labelKey)));
  if (hintKey) label.append(h('span', 'label-hint', t(hintKey)));
  const cell = h('span', 'setting-control');
  cell.append(control);
  row.append(label, cell);
  return row;
}

function sectionNote(key, tone) {
  return h('p', 'section-note' + (tone ? ' is-' + tone : ''), t(key));
}

function zenNote() {
  const note = sectionNote('settings.zenNote');
  const link = h('a', 'text-link', 'zen-browser.app');
  link.href = 'https://zen-browser.app/';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  note.append(link);
  return note;
}

function makeToggle(value, onChange, ariaKey) {
  const label = h('label', 'toggle');
  const input = h('input');
  input.type = 'checkbox';
  input.checked = Boolean(value);
  if (ariaKey) input.setAttribute('aria-label', t(ariaKey));
  const slider = h('span', 'slider');
  label.append(input, slider);
  input.addEventListener('change', () => {
    onChange(input.checked);
    markDirty();
  });
  return label;
}

function makeSegmented(options, current, onChange, ariaKey) {
  const control = h('span', 'segmented-control');
  control.setAttribute('role', 'radiogroup');
  if (ariaKey) control.setAttribute('aria-label', t(ariaKey));
  for (const option of options) {
    const label = h('label', 'segmented-option');
    const input = h('input');
    input.type = 'radio';
    input.name = ariaKey || 'segmented';
    input.value = option.value;
    input.checked = String(current) === String(option.value);
    input.addEventListener('change', () => {
      if (input.checked) {
        onChange(option.value);
        markDirty();
      }
    });
    label.append(input, h('span', '', option.labelKey ? t(option.labelKey) : option.label));
    control.append(label);
  }
  return control;
}

function makeSliderRow(labelKey, hintKey, options) {
  const row = h('div', 'slider-row' + (options.disabled ? ' is-disabled' : ''));
  const group = h('span', 'slider-label-group');
  group.append(h('span', 'slider-label', t(labelKey)), h('span', 'slider-hint', t(hintKey)));
  const input = h('input');
  input.type = 'range';
  input.min = String(options.min);
  input.max = String(options.max);
  input.step = String(options.step);
  input.value = String(options.value);
  input.disabled = Boolean(options.disabled);
  input.setAttribute('aria-label', t(labelKey));
  const out = h('span', 'slider-value', input.value + (options.suffix || ''));
  input.addEventListener('input', () => {
    out.textContent = input.value + (options.suffix || '');
  });
  input.addEventListener('change', () => {
    options.onChange(Number(input.value));
    markDirty();
  });
  row.append(group, input, out);
  return row;
}

function makeColorRow() {
  const row = h('div', 'setting-row has-segmented');
  const label = h('span', 'setting-label');
  label.append(h('span', 'label-main', t('settings.color')), h('span', 'label-hint', t('settings.colorHint')));
  const cell = h('span', 'setting-control');
  const swatches = h('span', 'swatches');
  for (const color of COLORS) {
    const button = h('button', 'swatch color-' + color);
    button.type = 'button';
    button.title = t('settings.color' + color.charAt(0).toUpperCase() + color.slice(1));
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(draft.grouping.fixedColor === color));
    button.addEventListener('click', () => {
      draft.grouping.fixedColor = color;
      updateSwatches();
      markDirty();
    });
    swatches.append(button);
  }
  function updateSwatches() {
    [...swatches.children].forEach((node) => {
      const color = node.className.replace('swatch color-', '');
      node.setAttribute('aria-pressed', String(draft.grouping.fixedColor === color));
    });
  }
  cell.append(swatches);
  row.append(label, cell);
  return row;
}

function buildGeneral() {
  const auto = draft.general.autoGroup;
  const trigger = draft.general.triggers;
  const triggerRow = (key, name) => {
    const control = makeToggle(trigger[key], (value) => { trigger[key] = value; }, 'settings.trigger' + name);
    if (!auto) control.querySelector('input').disabled = true;
    return settingRow(
      'settings.trigger' + name,
      'settings.trigger' + name + 'Hint',
      control,
      auto ? '' : 'is-disabled',
    );
  };
  const rows = [
    sectionNote('settings.generalNote'),
    settingRow('settings.autoGroup', 'settings.autoGroupHint',
      makeToggle(auto, (value) => {
        draft.general.autoGroup = value;
        renderContent();
      }, 'settings.autoGroup')),
    (() => {
      const scopeControl = makeSegmented([
        { value: 'window', labelKey: 'settings.scopeWindow' },
        { value: 'all', labelKey: 'settings.scopeAll' },
      ], draft.general.scope, (value) => { draft.general.scope = value; }, 'settings.scope');
      if (!auto) scopeControl.querySelectorAll('input').forEach((input) => { input.disabled = true; });
      return settingRow(
        'settings.scope',
        'settings.scopeHint',
        scopeControl,
        'has-segmented' + (auto ? '' : ' is-disabled'),
      );
    })(),
    makeSliderRow('settings.debounce', 'settings.debounceHint', {
      min: 200,
      max: 1500,
      step: 100,
      value: draft.general.debounceMs,
      suffix: ' ms',
      disabled: !auto,
      onChange: (value) => { draft.general.debounceMs = value; },
    }),
    h('p', 'rule-note', t('settings.triggersHint')),
    triggerRow('created', 'Created'),
    triggerRow('updated', 'Updated'),
    triggerRow('moved', 'Moved'),
    triggerRow('activated', 'Activated'),
    settingRow('settings.includePinned', 'settings.includePinnedHint',
      makeToggle(draft.general.includePinned, (value) => {
        draft.general.includePinned = value;
        renderContent();
      }, 'settings.includePinned')),
    draft.general.includePinned ? sectionNote('settings.includePinnedWarning', 'warning') : null,
    settingRow('settings.minGroupSize', 'settings.minGroupSizeHint',
      makeSegmented([
        { value: 2, label: '2' },
        { value: 3, label: '3' },
        { value: 4, label: '4' },
      ], draft.general.minGroupSize, (value) => { draft.general.minGroupSize = Number(value); }, 'settings.minGroupSize'), 'has-segmented'),
    (() => {
      const control = makeToggle(draft.general.dissolveSingletons, (value) => {
        draft.general.dissolveSingletons = value;
      }, 'settings.dissolveSingletons');
      const canUngroup = detectCapabilities(api).ungroup;
      const disabled = !auto || !canUngroup;
      if (disabled) control.querySelector('input').disabled = true;
      return settingRow('settings.dissolveSingletons', 'settings.dissolveSingletonsHint', control, disabled ? 'is-disabled' : '');
    })(),
    zenNote(),
  ];
  return rows;
}

function buildGrouping() {
  const rows = [
    sectionNote('settings.groupingNote'),
    settingRow('settings.normalization', 'settings.normalizationHint',
      makeSegmented([
        { value: 'hostname', labelKey: 'settings.normalizationHostname' },
        { value: 'registrableDomain', labelKey: 'settings.normalizationRegistrable' },
      ], draft.grouping.normalization, (value) => { draft.grouping.normalization = value; }, 'settings.normalization'), 'has-segmented'),
    settingRow('settings.stripWww', 'settings.stripWwwHint',
      makeToggle(draft.grouping.stripWww, (value) => { draft.grouping.stripWww = value; }, 'settings.stripWww')),
    settingRow('settings.colorMode', 'settings.colorModeHint',
      makeSegmented([
        { value: 'deterministic', labelKey: 'settings.deterministic' },
        { value: 'fixed', labelKey: 'settings.fixed' },
      ], draft.grouping.colorMode, (value) => {
        draft.grouping.colorMode = value;
        renderContent();
      }, 'settings.colorMode'), 'has-segmented'),
  ];
  if (draft.grouping.colorMode === 'fixed') rows.push(makeColorRow());
  return rows;
}

function buildRules() {
  const wrap = h('div', 'rules-wrap');
  const list = h('div', 'blacklist-list');
  if (!draft.rules.excludedDomains.length) {
    list.append(h('span', 'blacklist-empty', t('settings.none')));
  }
  for (const domain of draft.rules.excludedDomains) {
    const item = h('span', 'blacklist-item');
    item.append(h('span', '', domain));
    const remove = h('button', 'delete-btn');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('settings.remove') + ' ' + domain);
    remove.title = t('settings.remove');
    remove.innerHTML = icon('x', 14);
    remove.addEventListener('click', () => {
      draft.rules.excludedDomains = draft.rules.excludedDomains.filter((entry) => entry !== domain);
      renderContent();
      markDirty();
    });
    item.append(remove);
    list.append(item);
  }

  const form = h('div', 'blacklist-input-row');
  const input = h('input');
  input.type = 'text';
  input.placeholder = t('settings.addDomain');
  input.setAttribute('aria-label', t('settings.addDomain'));
  const error = h('p', 'form-error');
  error.hidden = true;
  const add = h('button', 'btn btn-sm btn-primary', t('settings.add'));
  add.type = 'button';
  function submit() {
    const raw = input.value.trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
    if (!raw) return;
    const valid = /^(\*\.)?([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/.test(raw) || raw === 'localhost';
    if (!valid) {
      error.textContent = t('settings.invalidHost');
      error.hidden = false;
      return;
    }
    error.hidden = true;
    if (!draft.rules.excludedDomains.includes(raw)) draft.rules.excludedDomains.push(raw);
    input.value = '';
    renderContent();
    markDirty();
  }
  add.addEventListener('click', submit);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  });
  form.append(input, add);

  const hint = h('p', 'rule-note', t('settings.excludedHint'));
  wrap.append(list, form, error, hint);
  return [wrap];
}

function buildAppearance() {
  return [
    settingRow('settings.theme', 'settings.themeHint',
      makeSegmented([
        { value: 'system', labelKey: 'settings.system' },
        { value: 'dark', labelKey: 'settings.dark' },
        { value: 'light', labelKey: 'settings.light' },
      ], draft.appearance.theme, (value) => {
        draft.appearance.theme = value;
        applyTheme(value);
      }, 'settings.theme'), 'has-segmented'),
    settingRow('settings.language', 'settings.languageHint',
      makeSegmented([
        { value: 'auto', labelKey: 'settings.auto' },
        { value: 'en', label: 'English' },
        { value: 'zh_CN', label: '中文' },
      ], draft.appearance.language, async (value) => {
        draft.appearance.language = value;
        await initI18n(value);
        renderTabs();
        renderContent();
        applyStatic(document);
      }, 'settings.language'), 'has-segmented'),
  ];
}

function buildAbout() {
  const caps = detectCapabilities(api);
  const hero = h('div', 'about-hero');
  const logo = h('span', 'about-logo');
  logo.innerHTML = icon('brandMark', 54);
  const heroText = h('div', 'about-hero-text');
  heroText.append(
    h('div', 'about-name', 'Huddler'),
    h('p', 'about-tagline', t('settings.aboutBody')),
  );
  hero.append(logo, heroText);

  const meta = h('div', 'about-meta');
  const row = (labelKey, valueNode, iconName) => {
    const item = h('div', 'about-meta-row');
    const label = h('span', 'about-meta-label');
    if (iconName) {
      const ic = h('span', 'about-meta-icon');
      ic.innerHTML = icon(iconName, 14);
      label.append(ic);
    }
    label.append(h('span', '', t(labelKey)));
    const value = h('span', 'about-meta-value');
    value.append(valueNode);
    item.append(label, value);
    return item;
  };

  const yesNo = (value) => h('span', '', t(value ? 'settings.capYes' : 'settings.capNo'));
  meta.append(
    row('settings.version', h('span', '', 'v' + api.runtime.getManifest().version), 'info'),
    row('settings.capGroup', yesNo(caps.group), 'layers'),
    row('settings.capUngroup', yesNo(caps.ungroup), 'x'),
    row('settings.capQuery', yesNo(caps.queryGroups), 'eye'),
    row('settings.capUpdate', yesNo(caps.updateGroup), 'settings'),
    row('settings.privacy', h('span', '', t('settings.footerPrivacy')), 'shield'),
  );

  const pill = h('a', 'about-pill');
  pill.href = 'https://github.com/ffainy/huddler';
  pill.target = '_blank';
  pill.rel = 'noopener noreferrer';
  pill.append(h('span', 'about-pill-text', 'github.com/ffainy/huddler'));
  const arrow = h('span', 'about-pill-icon');
  arrow.innerHTML = icon('tag', 12);
  pill.append(arrow);
  meta.append(row('settings.project', pill, 'info'));

  const section = h('section', 'section-body about-section');
  section.append(hero, meta);
  return [section];
}

const BUILDERS = {
  general: buildGeneral,
  grouping: buildGrouping,
  rules: buildRules,
  appearance: buildAppearance,
  about: buildAbout,
};

function renderTabs() {
  const nav = document.getElementById('tabs');
  nav.textContent = '';
  for (const tab of TAB_META) {
    const button = h('button', 'tab-btn' + (activeTab === tab.id ? ' active' : ''));
    button.type = 'button';
    button.role = 'tab';
    button.id = 'tab-' + tab.id;
    button.setAttribute('aria-selected', String(activeTab === tab.id));
    button.setAttribute('aria-controls', 'panel-' + tab.id);
    const ic = h('span', 'tab-icon');
    ic.innerHTML = icon(tab.icon, 16);
    button.append(ic, h('span', '', t(tab.key)));
    button.addEventListener('click', () => {
      activeTab = tab.id;
      renderTabs();
      renderContent();
    });
    nav.append(button);
  }
}

function renderContent() {
  const content = document.getElementById('tab-content');
  content.textContent = '';
  const meta = TAB_META.find((tab) => tab.id === activeTab) || TAB_META[0];
  const panel = h('section', 'tab-section active');
  panel.id = 'panel-' + meta.id;
  panel.role = 'tabpanel';
  const body = sectionBody(meta.icon, meta.key, BUILDERS[meta.id]());
  panel.append(body);
  content.append(panel);
  applyIcons(panel);
}

function isDirty() {
  return JSON.stringify(draft) !== JSON.stringify(saved);
}

function markDirty() {
  const dirty = isDirty();
  document.body.classList.toggle('is-dirty', dirty);
  const text = document.getElementById('saveStateText');
  text.textContent = t(dirty ? 'settings.unsaved' : 'settings.saved');
  text.setAttribute('data-i18n', dirty ? 'settings.unsaved' : 'settings.saved');
  document.getElementById('btnSave').disabled = !dirty || busy;
  document.body.dataset.dirty = String(dirty);
}

function showToast(key, tone) {
  const bar = document.getElementById('status-bar');
  bar.textContent = t(key);
  bar.classList.add('visible');
  if (tone) bar.dataset.tone = tone;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    bar.classList.remove('visible');
  }, 2400);
}

async function save() {
  if (!isDirty() || busy) return;
  busy = true;
  document.getElementById('btnSave').disabled = true;
  saved = clone(draft);
  await writeSettings(draft);
  busy = false;
  markDirty();
  showToast('settings.saved');
}

async function init() {
  saved = await readSettings();
  draft = clone(saved);
  await initI18n(draft.appearance.language);
  applyIcons(document);
  applyStatic(document);
  applyTheme(draft.appearance.theme);
  watchSystemTheme(() => draft.appearance.theme);
  document.getElementById('versionBadge').textContent = 'v' + api.runtime.getManifest().version;
  document.getElementById('footerAuthorText').textContent = t('settings.footerAuthor');

  renderTabs();
  renderContent();
  markDirty();

  document.getElementById('btnSave').addEventListener('click', save);
  document.getElementById('btnReset').addEventListener('click', () => {
    draft = clone(saved);
    renderTabs();
    renderContent();
    applyTheme(draft.appearance.theme);
    markDirty();
  });

  window.addEventListener('beforeunload', (event) => {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

document.addEventListener('DOMContentLoaded', init);
