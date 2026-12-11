import {invoke} from '@tauri-apps/api/core';
import {writeText} from '@tauri-apps/plugin-clipboard-manager';
import type {Sandbox,Settings} from '../models/sandbox';
export const inventory=()=>invoke<Sandbox[]>('inventory');
export const loadPreferences=()=>invoke<Settings>('load_preferences');
export const savePreferences=(settings:Settings)=>invoke<void>('save_preferences',{settings});
export const launch=(name:string,kind:'start'|'shell')=>invoke<void>('launch_sandbox',{name,kind});
export const copy=(value:string)=>writeText(value);
