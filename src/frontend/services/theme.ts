import type {Theme} from '../models/view';

export function systemTheme():Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme:Theme) {
  document.documentElement.dataset.theme = theme;
}
