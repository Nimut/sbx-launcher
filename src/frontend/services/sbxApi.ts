import {invoke} from '@tauri-apps/api/core';
import {writeText} from '@tauri-apps/plugin-clipboard-manager';
import {appError,type ErrorCode} from '../models/errors';
import type {LicenseCatalog,SystemInfo} from '../models/about';
import type {CommandKind,Entry,Sandbox,Settings} from '../models/sandbox';
import type {CreateSandboxRequest} from '../models/sandboxCreation';
import type {ViewChanges,ViewSettings} from '../models/view';

type Preferences = Settings & {view:ViewSettings};
let pendingViewSave:Promise<void> = Promise.resolve();
async function call<T>(command:string,code:ErrorCode,args?:Record<string,unknown>):Promise<T> {
  try{return await invoke<T>(command,args);}
  catch(cause){throw appError(cause,code);}
}
export const systemInfo=()=>call<SystemInfo>('system_info','INTERNAL');
export const thirdPartyLicenses=()=>call<LicenseCatalog>('third_party_licenses','INTERNAL');
export const inventory=()=>call<Sandbox[]>('inventory','COMMAND_FAILED');
export const loadPreferences=()=>call<Preferences>('load_preferences','PREFERENCES_READ');
export const recreatePreferences=(settings:Settings,view:ViewSettings)=>call<void>('recreate_preferences','PREFERENCES_WRITE',{settings,view});
export function saveViewPreferences(view:ViewChanges):Promise<void> {
  const save = pendingViewSave.then(()=>call<void>('save_view_preferences','PREFERENCES_WRITE',{view}));
  pendingViewSave = save.catch(()=>{});
  return save;
}
export const updateSandboxEntry=(name:string,changes:Partial<Entry>)=>call<Settings>('update_sandbox_entry','PREFERENCES_WRITE',{name,changes});
export const createGroup=(name:string,parent:string)=>call<Settings>('create_group','PREFERENCES_WRITE',parent?{name,parent}:{name});
export const deleteGroup=(groupId:string)=>call<Settings>('delete_group','PREFERENCES_WRITE',{groupId});
export const createSandbox=(request:CreateSandboxRequest)=>call<void>('create_sandbox','COMMAND_FAILED',{request});
export const selectHostDirectory=(initialDirectory:string)=>call<string|null>('select_host_directory','INTERNAL',{initialDirectory:initialDirectory||null});
export const launch=(name:string,kind:CommandKind)=>call<void>('launch_sandbox','TERMINAL_START_FAILED',{name,kind});
export async function copy(value:string):Promise<void> {
  try{await writeText(value);}
  catch(cause){throw appError(cause,'CLIPBOARD_WRITE_FAILED');}
}
