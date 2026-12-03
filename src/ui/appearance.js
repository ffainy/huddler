import { api } from '../util/browser.js';
import { normalizeSettings } from '../core/settings.js';

export async function readSettings() {
  const stored = await api.storage.local.get('settings');
  return normalizeSettings(stored ? stored.settings : undefined);
}

export async function writeSettings(settings) {
  const normalized = normalizeSettings(settings);
  await api.storage.local.set({ settings: normalized });
  return normalized;
}

export function applyTheme(preference) {
  const wantsDark =
    preference === 'dark' ||
    (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = wantsDark ? 'dark' : 'light';
  document.documentElement.dataset.dpTheme = wantsDark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = wantsDark ? 'dark' : 'light';
}

export function watchSystemTheme(getPreference) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', () => {
    if (getPreference() === 'system') applyTheme('system');
  });
}
