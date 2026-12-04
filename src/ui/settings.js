import { api } from '../util/browser.js';
import { initI18n, t, applyStatic } from './i18n.js';
import { icon, applyIcons } from './icons.js';
import { readSettings, writeSettings, applyTheme, watchSystemTheme } from './appearance.js';
import { detectCapabilities } from '../core/capability.js';
import { normalizeCustomRules } from '../core/settings.js';

const TAB_META = [
  { id: 'general', key: 'settings_general', icon: 'sliders' },
  { id: 'grouping', key: 'settings_grouping', icon: 'layers' },
  { id: 'rules', key: 'settings_rules', icon: 'tag' },
  { id: 'appearance', key: 'settings_appearance', icon: 'palette' },
  { id: 'about', key: 'settings_about', icon: 'info' },
];

const COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

let saved = null;
let draft = null;
let activeTab = 'general';
let busy = false;
let editingDomainGroupId = null;
let editingCustomRuleId = null;

const clone = (value) => JSON.parse(JSON.stringify(value));
const DOMAIN_PATTERN = /^(\*\.)?([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/;
const IPV4_PATTERN = /^(\d{1,3}\.){3}\d{1,3}$/;

function newDomainGroupId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return 'dg_' + globalThis.crypto.randomUUID();
  }
  return 'dg_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function normalizeDomainInput(raw) {
  let value = String(raw || '').trim().toLowerCase();
  value = value.replace(/^https?:\/\//, '').split('/')[0];
  return value.replace(/^\.+/, '').replace(/\.+$/, '');
}

function parseDomainList(raw) {
  return [...new Set(String(raw || '').split(/[\s,，]+/).map(normalizeDomainInput).filter(Boolean))];
}

function isValidDomainEntry(entry) {
  if (entry === 'localhost') return true;
  if (entry.startsWith('*.')) return DOMAIN_PATTERN.test(entry) && entry.length > 2;
  return DOMAIN_PATTERN.test(entry) || IPV4_PATTERN.test(entry);
}

function duplicateDomainName(domains, editingId) {
  for (const domain of domains) {
    const other = draft.rules.domainGroups.find((group) => group.id !== editingId && group.domains.includes(domain));
    if (other) return other.title;
  }
  return null;
}

function newCustomRuleId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return 'rule_' + globalThis.crypto.randomUUID();
  }
  return 'rule_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function parseTextList(raw, separator) {
  return [...new Set(String(raw || '').split(separator).map((entry) => entry.trim()).filter(Boolean))];
}

function parsePatternList(raw) {
  return parseTextList(raw, /[\n,，]+/);
}

function parseKeywordList(raw) {
  const out = [];
  const seen = new Set();
  for (const entry of parseTextList(raw, /[\n,，]+/)) {
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

function duplicateRuleName(name, editingId) {
  return draft.rules.custom.some(
    (rule) => rule.id !== editingId && rule.name.toLowerCase() === name.toLowerCase(),
  );
}

function moveCustomRule(index, delta) {
  const rules = draft.rules.custom;
  const target = index + delta;
  if (target < 0 || target >= rules.length) return;
  const [rule] = rules.splice(index, 1);
  rules.splice(target, 0, rule);
  renderContent();
  markDirty();
}

function ruleSummary(rule) {
  const parts = [];
  if (rule.match.hosts.length) parts.push(rule.match.hosts.join(' · '));
  if (rule.match.urlPatterns.length) parts.push(rule.match.urlPatterns.join(' · '));
  if (rule.match.titleKeywords.length) parts.push(rule.match.titleKeywords.map((value) => '"' + value + '"').join(' · '));
  return parts.join('  ·  ');
}

function moveDomainGroup(index, delta) {
  const groups = draft.rules.domainGroups;
  const target = index + delta;
  if (target < 0 || target >= groups.length) return;
  const [group] = groups.splice(index, 1);
  groups.splice(target, 0, group);
  renderContent();
  markDirty();
}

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
  const note = sectionNote('settings_zenNote');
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
  label.append(h('span', 'label-main', t('settings_color')), h('span', 'label-hint', t('settings_colorHint')));
  const cell = h('span', 'setting-control');
  const swatches = h('span', 'swatches');
  for (const color of COLORS) {
    const button = h('button', 'swatch color-' + color);
    button.type = 'button';
    button.title = t('settings_color' + color.charAt(0).toUpperCase() + color.slice(1));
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
    const control = makeToggle(trigger[key], (value) => { trigger[key] = value; }, 'settings_trigger' + name);
    if (!auto) control.querySelector('input').disabled = true;
    return settingRow(
      'settings_trigger' + name,
      'settings_trigger' + name + 'Hint',
      control,
      auto ? '' : 'is-disabled',
    );
  };
  const rows = [
    sectionNote('settings_generalNote'),
    settingRow('settings_autoGroup', 'settings_autoGroupHint',
      makeToggle(auto, (value) => {
        draft.general.autoGroup = value;
        renderContent();
      }, 'settings_autoGroup')),
    (() => {
      const scopeControl = makeSegmented([
        { value: 'window', labelKey: 'settings_scopeWindow' },
        { value: 'all', labelKey: 'settings_scopeAll' },
      ], draft.general.scope, (value) => { draft.general.scope = value; }, 'settings_scope');
      if (!auto) scopeControl.querySelectorAll('input').forEach((input) => { input.disabled = true; });
      return settingRow(
        'settings_scope',
        'settings_scopeHint',
        scopeControl,
        'has-segmented' + (auto ? '' : ' is-disabled'),
      );
    })(),
    makeSliderRow('settings_debounce', 'settings_debounceHint', {
      min: 200,
      max: 1500,
      step: 100,
      value: draft.general.debounceMs,
      suffix: ' ms',
      disabled: !auto,
      onChange: (value) => { draft.general.debounceMs = value; },
    }),
    h('p', 'rule-note', t('settings_triggersHint')),
    triggerRow('created', 'Created'),
    triggerRow('updated', 'Updated'),
    triggerRow('moved', 'Moved'),
    triggerRow('activated', 'Activated'),
    settingRow('settings_includePinned', 'settings_includePinnedHint',
      makeToggle(draft.general.includePinned, (value) => {
        draft.general.includePinned = value;
        renderContent();
      }, 'settings_includePinned')),
    draft.general.includePinned ? sectionNote('settings_includePinnedWarning', 'warning') : null,
    settingRow('settings_minGroupSize', 'settings_minGroupSizeHint',
      makeSegmented([
        { value: 2, label: '2' },
        { value: 3, label: '3' },
        { value: 4, label: '4' },
      ], draft.general.minGroupSize, (value) => { draft.general.minGroupSize = Number(value); }, 'settings_minGroupSize'), 'has-segmented'),
    (() => {
      const control = makeToggle(draft.general.dissolveSingletons, (value) => {
        draft.general.dissolveSingletons = value;
      }, 'settings_dissolveSingletons');
      const canUngroup = detectCapabilities(api).ungroup;
      const disabled = !auto || !canUngroup;
      if (disabled) control.querySelector('input').disabled = true;
      return settingRow('settings_dissolveSingletons', 'settings_dissolveSingletonsHint', control, disabled ? 'is-disabled' : '');
    })(),
    zenNote(),
  ];
  return rows;
}

function buildGrouping() {
  const rows = [
    sectionNote('settings_groupingNote'),
    settingRow('settings_normalization', 'settings_normalizationHint',
      makeSegmented([
        { value: 'hostname', labelKey: 'settings_normalizationHostname' },
        { value: 'registrableDomain', labelKey: 'settings_normalizationRegistrable' },
      ], draft.grouping.normalization, (value) => { draft.grouping.normalization = value; }, 'settings_normalization'), 'has-segmented'),
    settingRow('settings_stripWww', 'settings_stripWwwHint',
      makeToggle(draft.grouping.stripWww, (value) => { draft.grouping.stripWww = value; }, 'settings_stripWww')),
    settingRow('settings_colorMode', 'settings_colorModeHint',
      makeSegmented([
        { value: 'deterministic', labelKey: 'settings_deterministic' },
        { value: 'fixed', labelKey: 'settings_fixed' },
      ], draft.grouping.colorMode, (value) => {
        draft.grouping.colorMode = value;
        renderContent();
      }, 'settings_colorMode'), 'has-segmented'),
  ];
  if (draft.grouping.colorMode === 'fixed') rows.push(makeColorRow());
  return rows;
}

function buildBuiltinRulesSection() {
  if (!draft.rules.browserPages) draft.rules.browserPages = { enabled: true };
  const rule = draft.rules.browserPages;
  const section = h('div', 'rules-subsection');
  section.append(h('h3', 'rules-heading', t('settings_builtinRules')));
  section.append(h('p', 'rule-note', t('settings_builtinRulesHint')));

  const card = h('div', 'cluster-card' + (rule.enabled === false ? ' is-disabled' : ''));
  const swatch = h('span', 'cluster-swatch is-auto');
  swatch.setAttribute('aria-hidden', 'true');
  const main = h('div', 'cluster-card-main');
  const titleRow = h('div', 'cluster-card-title-row');
  titleRow.append(
    h('span', 'cluster-card-title', t('settings_browserPages')),
    h('span', 'cluster-badge', t('settings_builtinBadge')),
  );
  main.append(titleRow, h('span', 'cluster-card-domains', t('settings_browserPagesExamples')));
  const actions = h('div', 'cluster-card-actions');
  const enabled = h('input');
  enabled.type = 'checkbox';
  enabled.checked = rule.enabled !== false;
  enabled.setAttribute('aria-label', t('settings_browserPagesToggle') + ': ' + t('settings_browserPages'));
  enabled.title = t('settings_browserPagesToggle');
  enabled.addEventListener('change', () => {
    rule.enabled = enabled.checked;
    renderContent();
    markDirty();
  });
  actions.append(enabled);
  card.append(swatch, main, actions);
  const list = h('div', 'cluster-list');
  list.append(card);
  section.append(list, h('p', 'rule-note', t('settings_browserPagesExcluded')));
  return section;
}

function buildCustomRulesSection() {
  const section = h('div', 'rules-subsection');
  const headingRow = h('div', 'rules-heading-row');
  headingRow.append(h('h3', 'rules-heading', t('settings_customRules')));

  const tools = h('div', 'rules-tools');
  const exportRules = h('button', 'btn btn-xs btn-secondary', t('settings_exportRules'));
  exportRules.type = 'button';
  exportRules.addEventListener('click', () => {
    const payload = JSON.stringify({ version: 1, rules: draft.rules.custom }, null, 2);
    const link = h('a');
    link.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    link.download = 'huddler-rules.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  const importRules = h('button', 'btn btn-xs btn-secondary', t('settings_importRules'));
  importRules.type = 'button';
  importRules.addEventListener('click', () => {
    const picker = h('input');
    picker.type = 'file';
    picker.accept = 'application/json,.json';
    picker.hidden = true;
    picker.addEventListener('change', async () => {
      const file = picker.files && picker.files[0];
      picker.remove();
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const raw = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.rules) ? parsed.rules : null;
        if (!raw) throw new Error('not a rules file');
        draft.rules.custom = normalizeCustomRules(raw);
        editingCustomRuleId = null;
        renderContent();
        markDirty();
        showToast('settings_rulesImported');
      } catch {
        showToast('settings_rulesImportError', 'error');
      }
    });
    document.body.append(picker);
    picker.click();
  });
  tools.append(exportRules, importRules);
  headingRow.append(tools);
  section.append(headingRow, h('p', 'rule-note', t('settings_customRulesHint')));

  const list = h('div', 'cluster-list');
  if (!draft.rules.custom.length) {
    list.append(h('p', 'cluster-empty', t('settings_ruleEmpty')));
  }
  draft.rules.custom.forEach((rule, index) => {
    const card = h('div', 'cluster-card' + (rule.enabled === false ? ' is-disabled' : ''));
    const swatch = h('span', 'cluster-swatch' + (rule.color ? ' color-' + rule.color : ' is-auto'));
    swatch.setAttribute('aria-hidden', 'true');
    const main = h('div', 'cluster-card-main');
    const titleRow = h('div', 'cluster-card-title-row');
    titleRow.append(h('span', 'cluster-card-title', rule.name));
    const priority = h('span', 'cluster-priority', String(rule.priority));
    priority.title = t('settings_rulePriority') + ': ' + rule.priority;
    priority.setAttribute('aria-label', t('settings_rulePriority') + ': ' + rule.priority);
    titleRow.append(priority);
    main.append(titleRow, h('span', 'cluster-card-domains', ruleSummary(rule)));
    const actions = h('div', 'cluster-card-actions');

    const enabled = h('input');
    enabled.type = 'checkbox';
    enabled.checked = rule.enabled !== false;
    enabled.setAttribute('aria-label', t('settings_ruleEnabled') + ': ' + rule.name);
    enabled.title = t('settings_ruleEnabled');
    enabled.addEventListener('change', () => {
      rule.enabled = enabled.checked;
      renderContent();
      markDirty();
    });
    actions.append(enabled);

    const up = h('button', 'btn btn-xs btn-secondary', '↑');
    up.type = 'button';
    up.disabled = index === 0;
    up.setAttribute('aria-label', t('settings_moveUp'));
    up.title = t('settings_moveUp');
    up.addEventListener('click', () => moveCustomRule(index, -1));
    const down = h('button', 'btn btn-xs btn-secondary', '↓');
    down.type = 'button';
    down.disabled = index === draft.rules.custom.length - 1;
    down.setAttribute('aria-label', t('settings_moveDown'));
    down.title = t('settings_moveDown');
    down.addEventListener('click', () => moveCustomRule(index, 1));
    const edit = h('button', 'btn btn-xs btn-secondary', t('settings_edit'));
    edit.type = 'button';
    edit.addEventListener('click', () => {
      editingCustomRuleId = rule.id;
      renderContent();
    });
    const remove = h('button', 'btn btn-xs btn-danger', t('settings_remove'));
    remove.type = 'button';
    remove.addEventListener('click', () => {
      draft.rules.custom = draft.rules.custom.filter((entry) => entry.id !== rule.id);
      if (editingCustomRuleId === rule.id) editingCustomRuleId = null;
      renderContent();
      markDirty();
    });
    actions.append(up, down, edit, remove);
    card.append(swatch, main, actions);
    list.append(card);
  });
  section.append(list);

  const editing = editingCustomRuleId
    ? draft.rules.custom.find((rule) => rule.id === editingCustomRuleId)
    : null;
  const editor = h('div', 'cluster-editor');
  editor.append(h('div', 'rules-heading', t(editing ? 'settings_editRule' : 'settings_addRule')));

  const field = (labelKey, control) => {
    const wrap = h('label', 'cluster-field');
    wrap.append(h('span', 'cluster-field-label', t(labelKey)), control);
    return wrap;
  };

  const nameInput = h('input');
  nameInput.type = 'text';
  nameInput.maxLength = 40;
  nameInput.placeholder = t('settings_groupNamePlaceholder');
  nameInput.value = editing ? editing.name : '';

  const priorityInput = h('input');
  priorityInput.type = 'number';
  priorityInput.min = '0';
  priorityInput.max = '999';
  priorityInput.step = '1';
  priorityInput.value = String(editing ? editing.priority : 0);

  const hostInput = h('input');
  hostInput.type = 'text';
  hostInput.placeholder = t('settings_groupDomainsPlaceholder');
  hostInput.value = editing ? editing.match.hosts.join(', ') : '';

  const urlInput = h('input');
  urlInput.type = 'text';
  urlInput.placeholder = t('settings_ruleUrlsPlaceholder');
  urlInput.value = editing ? editing.match.urlPatterns.join(', ') : '';

  const titleInput = h('input');
  titleInput.type = 'text';
  titleInput.placeholder = t('settings_ruleTitlesPlaceholder');
  titleInput.value = editing ? editing.match.titleKeywords.join(', ') : '';

  const colorSelect = h('select');
  const autoColor = h('option', '', t('settings_groupColorAuto'));
  autoColor.value = 'auto';
  colorSelect.append(autoColor);
  for (const color of COLORS) {
    const option = h('option', '', t('settings_color' + color.charAt(0).toUpperCase() + color.slice(1)));
    option.value = color;
    colorSelect.append(option);
  }
  colorSelect.value = editing && editing.color ? editing.color : 'auto';

  const error = h('p', 'form-error');
  error.hidden = true;

  function submitRule() {
    const name = nameInput.value.trim();
    const hosts = parseDomainList(hostInput.value);
    const urls = parsePatternList(urlInput.value);
    const titles = parseKeywordList(titleInput.value);
    error.hidden = true;
    if (!name) {
      error.textContent = t('settings_ruleEmptyName');
      error.hidden = false;
      nameInput.focus();
      return;
    }
    if (duplicateRuleName(name, editing ? editing.id : null)) {
      error.textContent = t('settings_duplicateRuleName');
      error.hidden = false;
      nameInput.focus();
      return;
    }
    if (!hosts.length && !urls.length && !titles.length) {
      error.textContent = t('settings_ruleEmptyMatch');
      error.hidden = false;
      hostInput.focus();
      return;
    }
    if (hosts.some((host) => !isValidDomainEntry(host))) {
      error.textContent = t('settings_invalidHost');
      error.hidden = false;
      hostInput.focus();
      return;
    }
    const priority = Math.max(0, Math.min(999, Math.round(Number(priorityInput.value) || 0)));
    const color = colorSelect.value === 'auto' ? null : colorSelect.value;
    if (editing) {
      editing.name = name;
      editing.priority = priority;
      editing.color = color;
      editing.match = { hosts, urlPatterns: urls, titleKeywords: titles };
    } else {
      draft.rules.custom.push({
        id: newCustomRuleId(),
        name,
        priority,
        color,
        enabled: true,
        match: { hosts, urlPatterns: urls, titleKeywords: titles },
      });
    }
    editingCustomRuleId = null;
    renderContent();
    markDirty();
  }

  const actions = h('div', 'cluster-editor-actions');
  if (editing) {
    const cancel = h('button', 'btn btn-sm btn-secondary', t('settings_cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      editingCustomRuleId = null;
      renderContent();
    });
    actions.append(cancel);
  }
  const save = h('button', 'btn btn-sm btn-primary', t(editing ? 'settings_saveRule' : 'settings_addRule'));
  save.type = 'button';
  save.addEventListener('click', submitRule);
  actions.append(save);

  const foot = h('div', 'cluster-editor-foot');
  foot.append(actions);
  editor.append(
    field('settings_groupName', nameInput),
    field('settings_rulePriority', priorityInput),
    h('p', 'rule-note', t('settings_rulePriorityHint')),
    field('settings_ruleHosts', hostInput),
    field('settings_ruleUrls', urlInput),
    field('settings_ruleTitles', titleInput),
    field('settings_groupColor', colorSelect),
    h('p', 'rule-note', t('settings_ruleMatchHint')),
    error,
    foot,
  );
  section.append(editor);
  return section;
}

function buildRules() {
  const wrap = h('div', 'rules-wrap');
  wrap.append(buildBuiltinRulesSection(), buildCustomRulesSection());
  const editing = editingDomainGroupId
    ? draft.rules.domainGroups.find((group) => group.id === editingDomainGroupId)
    : null;

  const groupsSection = h('div', 'rules-subsection');
  groupsSection.append(h('h3', 'rules-heading', t('settings_domainGroups')));
  groupsSection.append(h('p', 'rule-note', t('settings_domainGroupsHint')));

  const groupList = h('div', 'cluster-list');
  if (!draft.rules.domainGroups.length) {
    groupList.append(h('p', 'cluster-empty', t('settings_groupEmpty')));
  }
  draft.rules.domainGroups.forEach((group, index) => {
    const card = h('div', 'cluster-card' + (group.enabled === false ? ' is-disabled' : ''));
    const swatch = h('span', 'cluster-swatch' + (group.color ? ' color-' + group.color : ' is-auto'));
    swatch.setAttribute('aria-hidden', 'true');
    const main = h('div', 'cluster-card-main');
    main.append(h('span', 'cluster-card-title', group.title));
    main.append(h('span', 'cluster-card-domains', group.domains.join(' · ')));
    const actions = h('div', 'cluster-card-actions');

    const enabled = h('input');
    enabled.type = 'checkbox';
    enabled.checked = group.enabled !== false;
    enabled.setAttribute('aria-label', t('settings_groupEnabled') + ': ' + group.title);
    enabled.title = t('settings_groupEnabled');
    enabled.addEventListener('change', () => {
      group.enabled = enabled.checked;
      renderContent();
      markDirty();
    });
    actions.append(enabled);

    const up = h('button', 'btn btn-xs btn-secondary', '↑');
    up.type = 'button';
    up.disabled = index === 0;
    up.setAttribute('aria-label', t('settings_moveUp'));
    up.title = t('settings_moveUp');
    up.addEventListener('click', () => moveDomainGroup(index, -1));
    const down = h('button', 'btn btn-xs btn-secondary', '↓');
    down.type = 'button';
    down.disabled = index === draft.rules.domainGroups.length - 1;
    down.setAttribute('aria-label', t('settings_moveDown'));
    down.title = t('settings_moveDown');
    down.addEventListener('click', () => moveDomainGroup(index, 1));
    const edit = h('button', 'btn btn-xs btn-secondary', t('settings_edit'));
    edit.type = 'button';
    edit.addEventListener('click', () => {
      editingDomainGroupId = group.id;
      renderContent();
    });
    const remove = h('button', 'btn btn-xs btn-danger', t('settings_remove'));
    remove.type = 'button';
    remove.addEventListener('click', () => {
      draft.rules.domainGroups = draft.rules.domainGroups.filter((entry) => entry.id !== group.id);
      if (editingDomainGroupId === group.id) editingDomainGroupId = null;
      renderContent();
      markDirty();
    });
    actions.append(up, down, edit, remove);
    card.append(swatch, main, actions);
    groupList.append(card);
  });
  groupsSection.append(groupList);

  const editor = h('div', 'cluster-editor');
  editor.append(h('div', 'rules-heading', t(editing ? 'settings_editDomainGroup' : 'settings_addDomainGroup')));

  const nameField = h('label', 'cluster-field');
  nameField.append(h('span', 'cluster-field-label', t('settings_groupName')));
  const nameInput = h('input');
  nameInput.type = 'text';
  nameInput.maxLength = 40;
  nameInput.placeholder = t('settings_groupNamePlaceholder');
  nameInput.value = editing ? editing.title : '';
  nameField.append(nameInput);

  const domainField = h('label', 'cluster-field');
  domainField.append(h('span', 'cluster-field-label', t('settings_groupDomains')));
  const domainInput = h('input');
  domainInput.type = 'text';
  domainInput.placeholder = t('settings_groupDomainsPlaceholder');
  domainInput.value = editing ? editing.domains.join(', ') : '';
  domainField.append(domainInput);

  const colorField = h('label', 'cluster-field');
  colorField.append(h('span', 'cluster-field-label', t('settings_groupColor')));
  const colorSelect = h('select');
  const autoColor = h('option', '', t('settings_groupColorAuto'));
  autoColor.value = 'auto';
  colorSelect.append(autoColor);
  for (const color of COLORS) {
    const option = h('option', '', t('settings_color' + color.charAt(0).toUpperCase() + color.slice(1)));
    option.value = color;
    colorSelect.append(option);
  }
  colorSelect.value = editing && editing.color ? editing.color : 'auto';
  colorField.append(colorSelect);

  const error = h('p', 'form-error');
  error.hidden = true;
  const warning = h('p', 'rule-note is-warning');
  warning.hidden = true;

  function updateWarning() {
    const duplicate = duplicateDomainName(parseDomainList(domainInput.value), editing ? editing.id : null);
    if (duplicate) {
      warning.textContent = t('settings_duplicateDomainWarning', { name: duplicate });
      warning.hidden = false;
    } else {
      warning.hidden = true;
    }
  }

  function submit() {
    const title = nameInput.value.trim();
    const domains = parseDomainList(domainInput.value);
    error.hidden = true;
    if (!title) {
      error.textContent = t('settings_invalidGroupName');
      error.hidden = false;
      nameInput.focus();
      return;
    }
    const duplicateName = draft.rules.domainGroups.some(
      (group) => group.id !== (editing ? editing.id : null) && group.title.toLowerCase() === title.toLowerCase(),
    );
    if (duplicateName) {
      error.textContent = t('settings_duplicateGroupName');
      error.hidden = false;
      nameInput.focus();
      return;
    }
    if (!domains.length || domains.some((domain) => !isValidDomainEntry(domain))) {
      error.textContent = t('settings_invalidGroupDomains');
      error.hidden = false;
      domainInput.focus();
      return;
    }
    const color = colorSelect.value === 'auto' ? null : colorSelect.value;
    if (editing) {
      editing.title = title;
      editing.domains = domains;
      editing.color = color;
    } else {
      draft.rules.domainGroups.push({ id: newDomainGroupId(), title, domains, color, enabled: true });
    }
    editingDomainGroupId = null;
    renderContent();
    markDirty();
  }

  const editorActions = h('div', 'cluster-editor-actions');
  if (editing) {
    const cancel = h('button', 'btn btn-sm btn-secondary', t('settings_cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      editingDomainGroupId = null;
      renderContent();
    });
    editorActions.append(cancel);
  }
  const saveGroup = h('button', 'btn btn-sm btn-primary', t(editing ? 'settings_saveGroup' : 'settings_addGroup'));
  saveGroup.type = 'button';
  saveGroup.addEventListener('click', submit);
  editorActions.append(saveGroup);

  const foot = h('div', 'cluster-editor-foot');
  foot.append(editorActions);
  editor.append(nameField, domainField, colorField, warning, error, foot);
  groupsSection.append(editor);
  wrap.append(groupsSection);

  const excludedSection = h('div', 'rules-subsection');
  excludedSection.append(h('h3', 'rules-heading', t('settings_excluded')));
  const list = h('div', 'blacklist-list');
  if (!draft.rules.excludedDomains.length) {
    list.append(h('span', 'blacklist-empty', t('settings_none')));
  }
  for (const domain of draft.rules.excludedDomains) {
    const item = h('span', 'blacklist-item');
    item.append(h('span', '', domain));
    const remove = h('button', 'delete-btn');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('settings_remove') + ' ' + domain);
    remove.title = t('settings_remove');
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
  input.placeholder = t('settings_addDomain');
  input.setAttribute('aria-label', t('settings_addDomain'));
  const excludedError = h('p', 'form-error');
  excludedError.hidden = true;
  const add = h('button', 'btn btn-sm btn-primary', t('settings_add'));
  add.type = 'button';
  function submitExcluded() {
    const raw = normalizeDomainInput(input.value);
    if (!raw) return;
    if (!isValidDomainEntry(raw)) {
      excludedError.textContent = t('settings_invalidHost');
      excludedError.hidden = false;
      return;
    }
    excludedError.hidden = true;
    if (!draft.rules.excludedDomains.includes(raw)) draft.rules.excludedDomains.push(raw);
    input.value = '';
    renderContent();
    markDirty();
  }
  add.addEventListener('click', submitExcluded);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitExcluded();
    }
  });
  form.append(input, add);

  const hint = h('p', 'rule-note', t('settings_excludedHint'));
  excludedSection.append(list, form, excludedError, hint);
  wrap.append(excludedSection);

  domainInput.addEventListener('input', updateWarning);
  updateWarning();
  return [wrap];
}

function buildAppearance() {
  return [
    settingRow('settings_theme', 'settings_themeHint',
      makeSegmented([
        { value: 'system', labelKey: 'settings_system' },
        { value: 'dark', labelKey: 'settings_dark' },
        { value: 'light', labelKey: 'settings_light' },
      ], draft.appearance.theme, (value) => {
        draft.appearance.theme = value;
        applyTheme(value);
      }, 'settings_theme'), 'has-segmented'),
    settingRow('settings_language', 'settings_languageHint',
      makeSegmented([
        { value: 'auto', labelKey: 'settings_auto' },
        { value: 'en', label: 'English' },
        { value: 'zh_CN', label: '中文' },
      ], draft.appearance.language, async (value) => {
        draft.appearance.language = value;
        await initI18n(value);
        renderTabs();
        renderContent();
        applyStatic(document);
      }, 'settings_language'), 'has-segmented'),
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
    h('p', 'about-tagline', t('settings_aboutBody')),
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

  const yesNo = (value) => h('span', '', t(value ? 'settings_capYes' : 'settings_capNo'));
  meta.append(
    row('settings_version', h('span', '', 'v' + api.runtime.getManifest().version), 'info'),
    row('settings_capGroup', yesNo(caps.group), 'layers'),
    row('settings_capUngroup', yesNo(caps.ungroup), 'x'),
    row('settings_capQuery', yesNo(caps.queryGroups), 'eye'),
    row('settings_capUpdate', yesNo(caps.updateGroup), 'settings'),
    row('settings_privacy', h('span', '', t('settings_footerPrivacy')), 'shield'),
  );

  const pill = h('a', 'about-pill');
  pill.href = 'https://github.com/ffainy/huddler';
  pill.target = '_blank';
  pill.rel = 'noopener noreferrer';
  pill.append(h('span', 'about-pill-text', 'github.com/ffainy/huddler'));
  const arrow = h('span', 'about-pill-icon');
  arrow.innerHTML = icon('tag', 12);
  pill.append(arrow);
  meta.append(row('settings_project', pill, 'info'));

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
  text.textContent = t(dirty ? 'settings_unsaved' : 'settings_saved');
  text.setAttribute('data-i18n', dirty ? 'settings_unsaved' : 'settings_saved');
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
  // Saving through the background wakes an MV3 event page and lets it schedule
  // an immediate auto run; a bare storage write can land while it is suspended.
  let response = null;
  try {
    response = await api.runtime.sendMessage({ type: 'save-settings', settings: draft });
  } catch {
    response = null;
  }
  if (response && response.settings) {
    saved = clone(response.settings);
    draft = clone(response.settings);
  } else {
    const normalized = await writeSettings(draft);
    saved = clone(normalized);
    draft = clone(normalized);
  }
  busy = false;
  markDirty();
  showToast('settings_saved');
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
  document.getElementById('footerAuthorText').textContent = t('settings_footerAuthor');

  renderTabs();
  renderContent();
  markDirty();

  document.getElementById('btnSave').addEventListener('click', save);
  document.getElementById('btnReset').addEventListener('click', () => {
    draft = clone(saved);
    editingDomainGroupId = null;
    editingCustomRuleId = null;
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