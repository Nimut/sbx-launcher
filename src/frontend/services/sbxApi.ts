import {invoke} from '@tauri-apps/api/core';
import {writeText} from '@tauri-apps/plugin-clipboard-manager';
import type {Sandbox,Settings} from '../models/sandbox';
import type {ViewSettings} from '../models/view';

type Preferences = Settings & {view:ViewSettings};
let pendingViewSave:Promise<void> = Promise.resolve();
export const inventory=()=>invoke<Sandbox[]>('inventory');
export const loadPreferences=()=>invoke<Preferences>('load_preferences');
export const recreatePreferences=(settings:Settings,view:ViewSettings)=>invoke<void>('recreate_preferences',{settings,view});
export function saveViewPreferences(view:ViewSettings):Promise<void> {
  const save = pendingViewSave.then(()=>invoke<void>('save_view_preferences',{view}));
  pendingViewSave = save.catch(()=>{});
  return save;
}
export const savePreferences=(settings:Settings)=>invoke<void>('save_preferences',{settings});
export const launch=(name:string,kind:'start'|'shell')=>invoke<void>('launch_sandbox',{name,kind});
export const copy=(value:string)=>writeText(value);
