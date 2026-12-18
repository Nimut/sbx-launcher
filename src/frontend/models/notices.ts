import type {AppError} from './errors.ts';
import {failure,isInvalidPreferences,type CommandFailure,type FeedbackError} from './feedback.ts';
import type {InventoryAvailability} from './inventoryAvailability.ts';

export type Notice = {
  id:string;
  onRetry?:()=>void;
  retryLabel?:string;
  action?:{label:string;description:string;onClick:()=>void};
  disabled?:boolean;
  compact?:boolean;
} & (
  | {target:'main'|'sidebar'|'launch'|'organization';error:FeedbackError}
  | {target:'clipboard';error:CommandFailure}
);

type ErrorsById = ReadonlyMap<string,FeedbackError>;
type NoticeSources = {
  availability:InventoryAvailability;
  selectedSandbox?:string;
  editingDisabled:boolean;
  preferences:{
    error:FeedbackError|null;
    recreateError:FeedbackError|null;
    loaded:boolean;
    busy:boolean;
    retry:()=>void;
    recreate:()=>void;
  };
  inventory:{
    error:(AppError & {sequence:number})|null;
    loaded:boolean;
    refreshing:boolean;
    refresh:()=>void;
    missingSandboxErrors:ErrorsById;
  };
  theme:{errors:readonly FeedbackError[];retryStorage:()=>void;retryWindow:()=>void};
  columns:{error:FeedbackError|null;retry:()=>void};
  move:{error?:FeedbackError;retry:()=>void};
  launches:readonly {error:CommandFailure|null;retry:()=>void}[];
  clipboardError:CommandFailure|null;
  sandboxCreation?:{error:FeedbackError|null;open:()=>void};
  groupCreation:{error:FeedbackError|null;canSave:boolean;nameConflict:boolean;save:()=>void};
  groupDeletion:{errors:ErrorsById;retry:(id:string)=>void};
  organization:{errors:ErrorsById;save:(name:string)=>void};
};

export const groupDeleteFeedbackId=(id:string)=>`group-delete-feedback-${id}`;

export function buildNotices({
  availability,selectedSandbox,editingDisabled,preferences,inventory,
  theme,columns,move,launches,clipboardError,sandboxCreation,groupCreation,groupDeletion,organization,
}:NoticeSources) {
  const all:Notice[]=[];
  const detailsSandbox=availability==='unavailable'?undefined:selectedSandbox;
  const {error:preferencesError,busy}=preferences;
  const {refresh,refreshing,missingSandboxErrors}=inventory;

  if(preferencesError)all.push({
    target:'main',id:'preferences-feedback',error:preferencesError,
    onRetry:preferences.retry,retryLabel:'Erneut prüfen',disabled:busy,
    action:isInvalidPreferences(preferencesError)?{
      label:'Einstellungen neu erstellen',onClick:preferences.recreate,
      description:'Bereits geladene Gruppen, Favoriten, Anzeigenamen und Hinweise sowie die aktuelle Darstellung werden übernommen.',
    }:undefined,
  });
  if(preferences.recreateError)all.push({
    target:'main',id:'preferences-create-feedback',error:preferences.recreateError,
  });
  if(inventory.error)all.push({
    target:'main',id:'inventory-feedback',
    error:failure('inventory',inventory.error,{hasData:inventory.loaded,sequence:inventory.error.sequence}),
    onRetry:refresh,retryLabel:'Erneut prüfen',disabled:refreshing,
  });

  // One preferences read failure can also surface while saving the theme or layout.
  if(columns.error&&columns.error.code!==preferencesError?.code)all.push({
    target:'main',id:'columns-feedback',error:columns.error,onRetry:columns.retry,disabled:busy,
  });
  for(const error of theme.errors){
    if(error.code===preferencesError?.code)continue;
    all.push({
      target:'main',id:`${error.id}-feedback`,error,
      onRetry:error.id==='theme'?theme.retryStorage:theme.retryWindow,disabled:busy,
    });
  }
  if(move.error)all.push({
    target:'main',id:'move-feedback',error:move.error,onRetry:move.retry,disabled:editingDisabled,
  });

  for(const {error,retry} of launches){
    if(!error)continue;
    all.push({
      target:error.sandbox===detailsSandbox?'launch':'main',
      id:error.commandKind==='shell'?'shell-feedback':'launch-feedback',error,
      onRetry:retry,disabled:availability!=='available'||missingSandboxErrors.has(error.sandbox),
    });
  }
  for(const [name,error] of missingSandboxErrors){
    const local=name===detailsSandbox;
    all.push({
      target:local?'launch':'main',id:`sandbox-missing-feedback-${name}`,
      error:local?error:{...error,title:`${error.title}: ${name}`},
      onRetry:refresh,retryLabel:'Liste aktualisieren',disabled:refreshing,
    });
  }
  if(clipboardError){
    const {sandbox,commandKind,title}=clipboardError;
    const label=commandKind==='shell'?'Shell-Befehl':'Startbefehl';
    all.push({
      target:sandbox===detailsSandbox?'clipboard':'main',id:'clipboard-feedback',compact:true,
      error:sandbox===detailsSandbox?clipboardError:{...clipboardError,title:`${title}: ${sandbox} (${label})`},
    });
  }

  if(sandboxCreation?.error)all.push({
    target:'main',id:'sandbox-create-feedback',error:sandboxCreation.error,
    onRetry:sandboxCreation.open,retryLabel:'Bearbeiten',disabled:availability!=='available',
  });
  if(groupCreation.error)all.push({
    target:'sidebar',id:'group-create-feedback',error:groupCreation.error,
    onRetry:groupCreation.nameConflict?undefined:groupCreation.save,disabled:!groupCreation.canSave,
  });
  for(const [id,error] of groupDeletion.errors)all.push({
    target:'sidebar',id:groupDeleteFeedbackId(id),error,
    onRetry:()=>groupDeletion.retry(id),disabled:editingDisabled,
  });
  for(const [name,error] of organization.errors){
    const local=preferences.loaded&&name===detailsSandbox;
    all.push({
      target:local?'organization':'main',id:`organization-feedback-${name}`,
      error:local?error:{...error,title:`${error.title}: ${name}`},
      onRetry:()=>organization.save(name),disabled:editingDisabled,
    });
  }

  all.sort((a,b)=>b.error.sequence-a.error.sequence);
  return {
    all,
    main:all.filter(notice=>notice.target==='main'),
    sidebar:all.filter(notice=>notice.target==='sidebar'),
    launch:all.filter(notice=>notice.target==='launch'),
    clipboard:all.find(notice=>notice.target==='clipboard'),
    organization:all.find(notice=>notice.target==='organization'),
  };
}
