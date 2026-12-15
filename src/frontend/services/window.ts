import {getCurrentWindow} from '@tauri-apps/api/window';
import {invoke} from '@tauri-apps/api/core';
import {appError} from '../models/errors';
import type {Theme} from '../models/view';

export async function setWindowTheme(theme:Theme):Promise<void> {
  try{await getCurrentWindow().setTheme(theme);}
  catch(cause){throw appError(cause,'WINDOW_THEME_FAILED');}
}

export async function showMainWindow():Promise<void> {
  try{await invoke('show_main_window');}
  catch(cause){throw appError(cause,'WINDOW_SHOW_FAILED');}
}
