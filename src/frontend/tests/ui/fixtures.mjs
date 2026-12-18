import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./fixtures.json',import.meta.url),'utf8');
const paths=JSON.parse(source).variants.sbxPaths;

export function fixtureDataForPlatform(platform='windows'){
  const path=paths[platform];
  if(typeof path!=='string')throw Error('Unbekannte Fixture-Plattform: '+platform);
  return JSON.parse(source,(key,value)=>key==='sbxPath'&&value==='$sbxPath'?path:value);
}

export const fixtureData=fixtureDataForPlatform();
export const fixtureTime=fixtureData.clock;
export const groupIds=Object.fromEntries(
  Object.entries(fixtureData.responses.load_preferences.groupNames).map(([id,name])=>[name,id])
);

// Serialized into an isolated browser context. Data and API responses come
// exclusively from fixtures.json, never from real preferences or processes.
export function installFixtures({theme,fixtures,options={}}) {
  const {view,...settings}=structuredClone(fixtures.responses.load_preferences);
  const inventory=structuredClone(fixtures.responses.inventory);
  view.theme=theme;
  if(options.empty){inventory.length=0;settings.groups=[];settings.entries={};delete settings.groupParents;settings.groupNames={};}
  if(options.sharedGroupNames){
    const group=fixtures.variants.sharedGroup;
    settings.groups.push(group.id);
    settings.groupNames[group.id]=group.name;
    settings.groupParents={...settings.groupParents,[group.id]:group.parent};
    settings.entries[group.sandbox].group=group.id;
  }
  if(options.emptyGroups)inventory.length=0;
  if(options.noFavorites)Object.values(settings.entries).forEach(entry=>{entry.favorite=false;});
  if(options.longNames)Object.assign(settings.entries['web-portal'],fixtures.variants.longNames);
  if(options.noSavedTheme)delete view.theme;
  const state={settings,inventory,view,creating:options.creating??false,failures:{...options.failures},loading:options.loading??false,
    preferencesLoading:options.preferencesLoading??false,windowApplying:options.windowApplying??false,
    windowVisible:false,windowShowing:options.windowShowing??false,
    viewSaving:options.viewSaving??false,fontsLoading:options.fontsLoading??false,
    windowShows:[],launching:{},finishLaunch:{},calls:[],requests:[],unexpected:[]};
  window.__SBX_SCREENSHOTS__=state;
  if(state.fontsLoading){
    const ready=new Promise(resolve=>{state.finishFontsLoading=()=>{state.fontsLoading=false;resolve(document.fonts);};});
    Object.defineProperty(document.fonts,'ready',{get:()=>ready});
  }
  const reject=error=>{throw structuredClone(error);};
  const NativeDate=Date;
  const fixedTime=NativeDate.parse(fixtures.clock);
  window.Date=class extends NativeDate {
    constructor(...args){super(...(args.length?args:[fixedTime]));}
    static now(){return fixedTime;}
  };
  window.isTauri=true;
  window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},invoke:async(command,args={})=>{
    state.calls.push(command);state.requests.push({command,args:structuredClone(args)});
    if(command==='system_info'||command==='third_party_licenses'){
      if(state.failures[command])reject({code:'INTERNAL',message:'Unavailable'});
      if(command==='system_info'&&state.failures.inventory==='missing')
        return {...fixtures.responses.system_info,sbxVersion:null,sbxPath:null};
      return fixtures.responses[command];
    }
    if(command==='load_preferences'){
      if(state.preferencesLoading)await new Promise(resolve=>{state.finishPreferencesLoading=()=>{state.preferencesLoading=false;resolve();};});
      if(state.failures.preferences)reject(fixtures.errors.load_preferences[state.failures.preferences]);
      return structuredClone({...state.settings,view:state.view});
    }
    if(command==='inventory'){
      if(state.loading)await new Promise(resolve=>{state.finishLoading=()=>{state.loading=false;resolve();};});
      if(state.failures.inventory)reject(fixtures.errors.inventory[state.failures.inventory]);
      return state.inventory;
    }
    if(command==='save_view_preferences'){
      if(state.viewSaving)await new Promise(resolve=>{state.finishViewSaving=()=>{state.viewSaving=false;resolve();};});
      if(state.failures.preferences)reject(fixtures.errors.load_preferences[state.failures.preferences]);
      if(state.failures.viewSave)reject(fixtures.errors.save_view_preferences);
      const {columns,...viewChanges}=args.view;
      if(columns)state.view.columns={...state.view.columns,...columns};
      Object.assign(state.view,viewChanges);
      return fixtures.responses[command];
    }
    if(['update_sandbox_entry','create_group','delete_group'].includes(command)){
      if(state.saving)await new Promise(resolve=>{state.finishSaving=()=>{state.saving=false;resolve();};});
      if(state.failures.preferences)reject(fixtures.errors.load_preferences[state.failures.preferences]);
      if(state.failures.save)reject(fixtures.errors.organizationWrite);
      if(command==='create_group'){
        const {name,parent}=args;
        const {groups,groupNames,groupParents}=state.settings;
        if(groups.some(id=>groupNames[id]===name&&groupParents?.[id]===parent))reject({code:'GROUP_NAME_CONFLICT'});
        const id='group-'+crypto.randomUUID();
        groups.push(id);
        groupNames[id]=name;
        if(parent)(state.settings.groupParents??={})[id]=parent;
      }else if(command==='delete_group'){
        const {groupId}=args;
        const {groups,groupNames,groupParents={},entries}=state.settings;
        const parent=groupParents[groupId]??'';
        const removed=new Set([groupId]);
        for(const id of removed){
          for(const [child,ancestor] of Object.entries(groupParents))if(ancestor===id)removed.add(child);
        }
        state.settings.groups=groups.filter(id=>!removed.has(id));
        for(const id of removed){
          delete groupNames[id];
          delete groupParents[id];
        }
        if(!Object.keys(groupParents).length)delete state.settings.groupParents;
        for(const entry of Object.values(entries))if(removed.has(entry.group))entry.group=parent;
      }else{
        const {name,changes}=args;
        const entry=state.settings.entries[name]??{group:'',favorite:false,label:'',note:''};
        state.settings.entries[name]={...entry,...changes};
      }
      return structuredClone(state.settings);
    }
    if(command==='recreate_preferences'){
      if(state.recreating)await new Promise(resolve=>{state.finishRecreating=()=>{state.recreating=false;resolve();};});
      if(state.failures.recreate)reject(fixtures.errors.recreate_preferences);
      state.settings=structuredClone(args.settings);state.view=structuredClone(args.view);
      state.failures.preferences=null;
      return fixtures.responses.recreate_preferences;
    }
    if(command==='create_sandbox'){
      if(state.creating)await new Promise(resolve=>{state.finishCreation=()=>{state.creating=false;resolve();};});
      if(state.failures.creation==='sbxStopped')reject(fixtures.errors.inventory.sbxStopped);
      if(state.failures.creation)reject({code:'VALIDATION_FAILED',message:'Der Projektordner ist nicht vorhanden.'});
      state.inventory=[...state.inventory,{name:'sbx-assigned',agent:args.request.agent,status:'stopped'}];
      return;
    }
    if(command==='select_host_directory'){
      if(state.failures.directory)reject({code:'INTERNAL',message:'Directory selection failed'});
      return state.selectedDirectory??null;
    }
    if(command==='launch_sandbox'){
      if(state.launching[args.kind])await new Promise(resolve=>{
        state.finishLaunch[args.kind]=()=>{state.launching[args.kind]=false;resolve();};
      });
      if(state.failures.launch==='sbxStopped')reject(fixtures.errors.inventory.sbxStopped);
      if(state.failures.launch)reject(fixtures.errors.launch_sandbox[state.failures.launch===true?'unavailable':state.failures.launch]);
      return fixtures.responses[command];
    }
    if(command==='plugin:clipboard-manager|write_text'){
      if(state.copying)await new Promise(resolve=>{state.finishCopying=()=>{state.copying=false;resolve();};});
      if(state.failures.clipboard)reject(fixtures.errors[command]);
      return fixtures.responses[command];
    }
    if(command==='plugin:window|set_theme'){
      if(state.windowApplying)await new Promise(resolve=>{state.finishWindowApplying=()=>{state.windowApplying=false;resolve();};});
      if(state.failures.windowTheme)reject(fixtures.errors[command]);
      return fixtures.responses[command];
    }
    if(command==='show_main_window'){
      if(state.windowShowing)await new Promise(resolve=>{state.finishWindowShowing=()=>{state.windowShowing=false;resolve();};});
      if(state.failures.showWindow)reject(fixtures.errors.show_main_window);
      const app=document.querySelector('.app');
      state.windowShows.push({
        theme:document.documentElement.dataset.theme,
        rows:[...document.querySelectorAll('.sandbox')].map(element=>element.dataset.sandboxName),
        selected:document.querySelector('.sandbox.selected')?.dataset.sandboxName??null,
        detailsVisible:Boolean(document.querySelector('.detail-top')?.getClientRects().length),
        errors:[...document.querySelectorAll('.feedback-title')].map(element=>element.textContent),
        loading:[...document.querySelectorAll('p.empty')].some(element=>element.textContent.includes('werden geladen')),
        layout:app?.className,fonts:document.fonts.status,
        sidebarWidth:app?getComputedStyle(app).getPropertyValue('--sidebar-width').trim():null,
      });
      state.windowVisible=true;
      return fixtures.responses[command];
    }
    state.unexpected.push(command);
    throw Error('Unsupported fixture IPC: '+command);
  }};
}
