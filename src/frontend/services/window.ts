import {getCurrentWindow} from '@tauri-apps/api/window';
import {appError} from '../models/errors';
import type {Theme} from '../models/view';

export async function setWindowTheme(theme:Theme):Promise<void> {
  try{await getCurrentWindow().setTheme(theme);}
  catch(cause){throw appError(cause,'WINDOW_THEME_FAILED');}
}
