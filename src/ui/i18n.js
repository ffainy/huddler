import { api } from '../util/browser.js';

let messages = {};
let language = 'en';

export function resolveLanguage(preference) {
  if (preference === 'en' || preference === 'zh_CN') return preference;
  const nav = String(navigator.language || 'en').toLowerCase();
  return nav.indexOf('zh') === 0 ? 'zh_CN' : 'en';
}

export async function initI18n(preference) {
  language = resolveLanguage(preference);
  messages = {};
  try {
    const response = await fetch(api.runtime.getURL('_locales/' + language + '/messages.json'));
    const data = await response.json();
    for (const [key, entry] of Object.entries(data)) messages[key] = entry.message;
  } catch {
    messages = {};
  }
  document.documentElement.lang = language.replace('_', '-');
  applyStatic(document);
  return language;
}

export function t(key, substitutions) {
  let value = Object.prototype.hasOwnProperty.call(messages, key) ? messages[key] : key;
  if (substitutions) {
    for (const [name, replacement] of Object.entries(substitutions)) {
      value = value.split('{' + name + '}').join(String(replacement));
    }
  }
  return value;
}

export function applyStatic(root) {
  const scope = root || document;
  for (const el of scope.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.getAttribute('data-i18n'));
  }
  for (const el of scope.querySelectorAll('[data-i18n-title]')) {
    el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
  }
  for (const el of scope.querySelectorAll('[data-i18n-aria-label]')) {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria-label')));
  }
  for (const el of scope.querySelectorAll('[data-i18n-placeholder]')) {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
  }
}

export function currentLanguage() {
  return language;
}
