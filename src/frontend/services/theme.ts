export type Theme = 'light' | 'dark';
const storageKey = 'sbx-launcher.theme';

export function loadTheme():Theme {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved==='light' || saved==='dark') return saved;
  } catch {
    // Keep the theme usable when local storage is unavailable.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme:Theme) {
  document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme:Theme) {
  localStorage.setItem(storageKey,theme);
}
