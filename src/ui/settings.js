import { api } from '../util/browser.js';
import { initI18n, t } from './i18n.js';
import { icon } from './icons.js';
import { applyTheme, readSettings, writeSettings, watchSystemTheme } from './appearance.js';
import { normalizeSettings } from '../core/settings.js';
import { detectCapabilities } from '../core/capability.js';
import { GROUP_COLORS } from '../util/color.js';

const byId = (id) => document.getElementById(id);

const TABS = [
  { id: 'general', icon: 'gear' },
  { id: 'grouping', icon: 'layers' },
  { id: 'rules', icon: 'shield' },
  { id: 'appearance', icon: 'spark' },
  { id: 'about', icon: 'code' },
];

let saved = null;
let draft = null;
let activeTab = 'general';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === 'string') node.textContent = text;
  return node;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function card(titleKey, content) {
  const section = el('section', 'card');
  const title = el('h2', 'section-title');
  title.innerHTML = icon('layers', 15);
  title.append(el('span', 'section-title-text', t(titleKey)));
  section.append(title);
  for (const node of content) section.append(node);
  return section;
}

function settingRow(mainKey, hintKey, control) {
  const row = el('div', 'setting-row');
  const copy = el('div', 'setting-copy');
  copy.append(el('span', 'setting-main', t(mainKey)), el('p', 'setting-hint', t(hintKey)));
  control.setAttribute('aria-label', t(mainKey));
  row.append(copy, control);
  return row;
}

function toggle(value, onChange, disabled) {
  const button = el('button', 'toggle');
  button.type = 'button';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', String(Boolean(value)));
  button.disabled = Boolean(disabled);
  button.addEventListener('click', () => onChange(!value));
  return button;
}

function segmented(options, value, onChange) {
  const group = el('div', 'segmented');
  group.setAttribute('role', 'radiogroup');
  for (const option of options) {
    const button = el('button', 'seg-btn', t(option.labelKey));
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(option.value === value));
    button.addEventListener('click', () => onChange(option.value));
    group.append(button);
  }
  return group;
}

function swatches(value, onChange) {
  const wrap = el('div', 'swatches');
  wrap.setAttribute('role', 'radiogroup');
  for (const color of GROUP_COLORS) {
    const button = el('button', 'swatch');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.style.background = 'var(--group-' + color + ')';
    button.setAttribute('aria-label', color);
    button.setAttribute('aria-checked', String(color === value));
    button.addEventListener('click', () => onChange(color));
    wrap.append(button);
  }
  return wrap;
}

function markDirty() {
  const dirty = JSON.stringify(normalizeSettings(draft)) !== JSON.stringify(saved);
  byId('dirty-dot').dataset.dirty = String(dirty);
  byId('dirty-text').textContent = t(dirty ? 'settings.unsaved' : 'settings.saved');
  byId('save').disabled = !dirty;
  return dirty;
}

function rerender() {
  renderTabs();
  renderPanel();
  markDirty();
}

function generalTab() {
  const frag = document.createDocumentFragment();
  frag.append(
    card('settings.general', [
      settingRow(
        'settings.autoGroup',
        'settings.autoGroupHint',
        toggle(draft.general.autoGroup, () => {}, true),
      ),
      settingRow(
        'settings.includePinned',
        'settings.includePinnedHint',
        toggle(draft.general.includePinned, (value) => {
          draft.general.includePinned = value;
          rerender();
        }),
      ),
      settingRow(
        'settings.minGroupSize',
        'settings.minGroupSizeHint',
        segmented(
          [
            { value: 2, labelKey: '2' },
            { value: 3, labelKey: '3' },
            { value: 4, labelKey: '4' },
          ],
          draft.general.minGroupSize,
          (value) => {
            draft.general.minGroupSize = Number(value);
            rerender();
          },
        ),
      ),
    ]),
  );
  return frag;
}

function groupingTab() {
  const frag = document.createDocumentFragment();
  const controls = [
    settingRow(
      'settings.normalization',
      'settings.normalizationHint',
      segmented(
        [
          { value: 'hostname', labelKey: 'settings.normalizationHostname' },
          { value: 'registrableDomain', labelKey: 'settings.normalizationRegistrable' },
        ],
        draft.grouping.normalization,
        (value) => {
          draft.grouping.normalization = value;
          rerender();
        },
      ),
    ),
    settingRow(
      'settings.stripWww',
      'settings.stripWwwHint',
      toggle(draft.grouping.stripWww, (value) => {
        draft.grouping.stripWww = value;
        rerender();
      }),
    ),
    settingRow(
      'settings.colorMode',
      'settings.colorModeHint',
      segmented(
        [
          { value: 'deterministic', labelKey: 'settings.deterministic' },
          { value: 'fixed', labelKey: 'settings.fixed' },
        ],
        draft.grouping.colorMode,
        (value) => {
          draft.grouping.colorMode = value;
          rerender();
        },
      ),
    ),
  ];
  if (draft.grouping.colorMode === 'fixed') {
    controls.push(
      settingRow(
        'settings.color',
        'settings.color',
        swatches(draft.grouping.fixedColor, (value) => {
          draft.grouping.fixedColor = value;
          rerender();
        }),
      ),
    );
  }
  frag.append(card('settings.grouping', controls));
  return frag;
}

function rulesTab() {
  const frag = document.createDocumentFragment();
  const chips = el('div', 'chips');
  if (draft.rules.excludedDomains.length === 0) {
    chips.append(el('p', 'setting-hint', t('settings.none')));
  }
  draft.rules.excludedDomains.forEach((domain, index) => {
    const chip = el('span', 'chip');
    chip.append(el('span', 'chip-label', domain));
    const remove = el('button', 'chip-remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('settings.remove') + ' ' + domain);
    remove.innerHTML = icon('x', 12);
    remove.addEventListener('click', () => {
      draft.rules.excludedDomains.splice(index, 1);
      rerender();
    });
    chip.append(remove);
    chips.append(chip);
  });

  const form = el('form', 'add-domain');
  const input = el('input', 'input');
  input.type = 'text';
  input.placeholder = t('settings.addDomain');
  input.setAttribute('aria-label', t('settings.addDomain'));
  const submit = el('button', 'btn btn-secondary', t('settings.add'));
  submit.type = 'submit';
  const error = el('p', 'setting-hint add-error');
  error.hidden = true;
  form.append(input, submit);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim().toLowerCase();
    const valid = /^(\*\.)?([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(value) || value === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(value);
    if (!valid) {
      error.textContent = t('settings.invalidHost');
      error.hidden = false;
      return;
    }
    error.hidden = true;
    if (!draft.rules.excludedDomains.includes(value)) draft.rules.excludedDomains.push(value);
    input.value = '';
    rerender();
  });

  const rulesCard = card('settings.excluded', [chips, form, error]);
  const soon = el('p', 'setting-hint', t('settings.rulesSoon'));
  frag.append(rulesCard, soon);
  return frag;
}

function appearanceTab() {
  const frag = document.createDocumentFragment();
  frag.append(
    card('settings.appearance', [
      settingRow(
        'settings.theme',
        'settings.themeHint',
        segmented(
          [
            { value: 'system', labelKey: 'settings.system' },
            { value: 'dark', labelKey: 'settings.dark' },
            { value: 'light', labelKey: 'settings.light' },
          ],
          draft.appearance.theme,
          (value) => {
            draft.appearance.theme = value;
            applyTheme(value);
            rerender();
          },
        ),
      ),
      settingRow(
        'settings.language',
        'settings.languageHint',
        segmented(
          [
            { value: 'auto', labelKey: 'settings.auto' },
            { value: 'en', labelKey: 'English' },
            { value: 'zh_CN', labelKey: '中文' },
          ],
          draft.appearance.language,
          async (value) => {
            draft.appearance.language = value;
            await initI18n(value);
            applyTheme(draft.appearance.theme);
            document.title = t('settings.title');
            rerender();
          },
        ),
      ),
    ]),
  );
  return frag;
}

function aboutTab() {
  const frag = document.createDocumentFragment();
  const caps = detectCapabilities(api);
  const missing = Object.entries(caps)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  const version = api.runtime.getManifest().version;

  const versionRow = settingRow('settings.version', 'settings.footer', el('span', 'badge', 'v' + version));
  const capsRow = settingRow(
    'settings.capabilities',
    'settings.capsMissing',
    el('span', 'badge', missing.length === 0 ? t('settings.capsOk') : t('settings.capsMissing', { list: missing.join(', ') })),
  );
  capsRow.querySelector('.setting-hint').textContent =
    missing.length === 0 ? t('settings.capsOk') : t('settings.capsMissing', { list: missing.join(', ') });

  const privacy = el('div', 'setting-row');
  const privacyCopy = el('div', 'setting-copy');
  privacyCopy.append(el('span', 'setting-main', t('settings.privacy')), el('p', 'setting-hint', t('settings.privacyHint')));
  privacy.append(privacyCopy);

  const link = el('a', 'topic-link', 'github.com/ffainy');
  link.href = 'https://github.com/ffainy';
  link.target = '_blank';
  link.rel = 'noreferrer';
  const project = el('div', 'setting-row');
  const projectCopy = el('div', 'setting-copy');
  projectCopy.append(el('span', 'setting-main', t('settings.project')));
  project.append(projectCopy, link);

  frag.append(card('settings.about', [versionRow, capsRow, privacy, project]));
  return frag;
}

const RENDERERS = {
  general: generalTab,
  grouping: groupingTab,
  rules: rulesTab,
  appearance: appearanceTab,
  about: aboutTab,
};

function renderTabs() {
  const nav = byId('tabs');
  nav.textContent = '';
  for (const tab of TABS) {
    const button = el('button', 'tab');
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(tab.id === activeTab));
    button.innerHTML = icon(tab.icon, 15);
    button.append(el('span', 'tab-label', t('settings.' + tab.id)));
    button.addEventListener('click', () => {
      activeTab = tab.id;
      renderTabs();
      renderPanel();
    });
    nav.append(button);
  }
}

function renderPanel() {
  const panel = byId('panel');
  panel.textContent = '';
  const render = RENDERERS[activeTab];
  panel.append(render());
}

async function save() {
  saved = await writeSettings(draft);
  draft = clone(saved);
  rerender();
}

function reset() {
  draft = clone(saved);
  applyTheme(draft.appearance.theme);
  rerender();
}

async function init() {
  saved = await readSettings();
  draft = clone(saved);
  applyTheme(draft.appearance.theme);
  watchSystemTheme(() => draft.appearance.theme);
  await initI18n(draft.appearance.language);

  byId('version').textContent = 'v' + api.runtime.getManifest().version;
  document.title = t('settings.title');

  renderTabs();
  renderPanel();
  markDirty();

  byId('save').addEventListener('click', save);
  byId('reset').addEventListener('click', reset);
  window.addEventListener('beforeunload', (event) => {
    if (JSON.stringify(normalizeSettings(draft)) !== JSON.stringify(saved)) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}

init();
