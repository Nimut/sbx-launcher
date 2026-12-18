import type {CommandKind} from './sandbox.ts';
import {appError,errorCode,errorDetails,type ErrorCode} from './errors.ts';
import appConfig from '../../app-config.json' with {type:'json'};
const {minimumVersion}=appConfig.sbx;
export {errorDetails} from './errors.ts';

export type FailureKind = 'inventory' | 'preferences' | 'recreate' | 'organization' | 'group-create' | 'group-delete' | 'save' | 'terminal' | 'shell' | 'sandbox-missing' | 'clipboard' | 'theme' | 'window' | 'columns' | 'group-name' | 'directory' | 'sandbox-create';
export type FeedbackError = {id:FailureKind;code:ErrorCode;title:string;message:string;details?:string;sbxPath?:string;sequence:number};

export type CommandFailure = FeedbackError & {sandbox:string;commandKind:CommandKind};

let failureSequence=0;
export function nextFailureSequence():number {return ++failureSequence;}

export function keepFailureOrder(error:FeedbackError,previous:FeedbackError|null|undefined):FeedbackError {
  return previous?.id===error.id?{...error,sequence:previous.sequence}:error;
}

export const isSbxUnavailable=(cause:unknown)=>errorCode(cause)==='SBX_UNAVAILABLE';
export const isSbxVersionUnsupported=(cause:unknown)=>errorCode(cause)==='SBX_VERSION_UNSUPPORTED';
export const isSbxVersionUnknown=(cause:unknown)=>errorCode(cause)==='SBX_VERSION_UNKNOWN';
export const isSbxDaemonError=(cause:unknown)=>errorCode(cause)==='SBX_DAEMON_STOPPED'||errorCode(cause)==='SBX_DAEMON_STATUS_UNKNOWN';
export const isDockerUnavailable=(cause:unknown)=>errorCode(cause)==='DOCKER_UNAVAILABLE';
export const isInventoryTimeout=(cause:unknown)=>errorCode(cause)==='COMMAND_TIMEOUT';
export const isInvalidInventoryResponse=(cause:unknown)=>errorCode(cause)==='INVALID_RESPONSE';
export const isInvalidPreferences=(cause:unknown)=>errorCode(cause)==='PREFERENCES_INVALID';
export const isPreferencesReadError=(cause:unknown)=>errorCode(cause)==='PREFERENCES_READ'||errorCode(cause)==='DATA_DIRECTORY_UNAVAILABLE';

const fallbackCodes:Record<FailureKind,ErrorCode>={
  inventory:'COMMAND_FAILED',preferences:'PREFERENCES_READ',recreate:'PREFERENCES_WRITE',
  organization:'PREFERENCES_WRITE','group-create':'PREFERENCES_WRITE','group-delete':'PREFERENCES_WRITE',save:'PREFERENCES_WRITE',
  terminal:'TERMINAL_START_FAILED',shell:'TERMINAL_START_FAILED','sandbox-missing':'SANDBOX_MISSING',
  clipboard:'CLIPBOARD_WRITE_FAILED',theme:'PREFERENCES_WRITE',window:'WINDOW_THEME_FAILED',columns:'PREFERENCES_WRITE',
  'group-name':'GROUP_NAME_CONFLICT',directory:'INTERNAL','sandbox-create':'COMMAND_FAILED',
};

export function failure(kind:FailureKind,cause?:unknown,options:{hasData?:boolean;sequence?:number}={}):FeedbackError {
  const issue=appError(cause,fallbackCodes[kind]);
  const details=issue.message;
  const messages:Record<FailureKind,[string,string]> = {
    inventory:['Aktualisierung fehlgeschlagen','Die Sandbox-Liste konnte nicht geladen werden. Prüfe, ob SBX und Docker verfügbar sind, und versuche es erneut.'],
    preferences:['Einstellungen nicht geladen','Gruppen, Favoriten und Notizen konnten nicht geladen werden. Versuche es erneut. Deine gespeicherten Einstellungen werden nicht überschrieben.'],
    recreate:['Einstellungen nicht neu erstellt','Die neue Einstellungsdatei konnte nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.'],
    save:['Speichern fehlgeschlagen','Die Änderungen konnten nicht gespeichert werden. Prüfe den Zugriff auf das Datenverzeichnis und versuche es erneut.'],
    organization:['Speichern fehlgeschlagen','Die Änderungen konnten nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut. Deine Eingaben bleiben erhalten.'],
    'group-create':['Gruppe nicht gespeichert','Die Gruppe konnte nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.'],
    'group-delete':['Gruppe nicht gelöscht','Die Gruppe konnte nicht gelöscht werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.'],
    terminal:['Terminalstart fehlgeschlagen','Die Sandbox konnte nicht im Terminal geöffnet werden. Prüfe, ob SBX und ein unterstütztes Terminal verfügbar sind. Versuche es anschließend erneut.'],
    shell:['Shellstart fehlgeschlagen','Die Linux-Shell konnte nicht geöffnet werden. Prüfe, ob SBX und ein unterstütztes Terminal verfügbar sind. Versuche es anschließend erneut.'],
    'sandbox-missing':['Sandbox nicht mehr verfügbar','Diese Sandbox ist nicht mehr verfügbar. Aktualisiere die Liste und wähle eine vorhandene Sandbox aus.'],
    clipboard:['Kopieren fehlgeschlagen','Bitte manuell kopieren.'],
    theme:['Darstellung nicht gespeichert','Die gewählte Darstellung ist aktiv, konnte aber nicht für den nächsten Start gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.'],
    window:['Fensterrahmen nicht angepasst','Die gewählte Darstellung ist aktiv. Der Fensterrahmen konnte nicht angepasst werden. Versuche es erneut oder starte die App neu.'],
    columns:['Spaltengrößen nicht gespeichert','Die gewählten Größen gelten für diese Sitzung, konnten aber nicht für den nächsten Start gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.'],
    'sandbox-create':['Sandbox nicht angelegt','Prüfe die technischen Details. Über „Bearbeiten“ kannst du deine Eingaben anpassen und es erneut versuchen.'],
    directory:['Ordnerauswahl fehlgeschlagen','Versuche es erneut oder gib den Pfad direkt ein.'],
    'group-name':['Gruppe bereits vorhanden','Dieser Gruppenname ist bereits vergeben. Wähle einen anderen Namen.'],
  };
  const id=(kind==='terminal'||kind==='shell')&&issue.code==='SANDBOX_MISSING'?'sandbox-missing':kind;
  let [title,message]=messages[id];
  if (kind==='preferences' && isInvalidPreferences(issue)) {
    title='Einstellungen beschädigt';
    message='Die gespeicherten Einstellungen sind ungültig. Korrigiere die Datei anhand der technischen Details oder erstelle eine neue. Versuche es anschließend erneut.';
  } else if (kind==='preferences' && isPreferencesReadError(issue)) {
    title='Einstellungen nicht lesbar';
    message='Die gespeicherten Einstellungen konnten nicht gelesen werden. Prüfe die Zugriffsrechte auf die Datei und das Datenverzeichnis. Versuche es anschließend erneut.';
  }
  if(kind==='inventory' && isSbxVersionUnsupported(issue)) {
    title='SBX-Version nicht unterstützt';
    message=`Diese App benötigt SBX ${minimumVersion} oder neuer. Aktualisiere SBX und versuche es erneut.`;
  } else if(kind==='inventory' && isSbxVersionUnknown(issue)) {
    title='SBX-Version nicht ermittelt';
    message=`Die SBX-Version konnte nicht ermittelt werden. Diese App benötigt SBX ${minimumVersion} oder neuer. Prüfe die SBX-Installation und versuche es erneut.`;
  } else if(kind==='inventory' && issue.code==='SBX_DAEMON_STOPPED') {
    title='SBX-Dienst nicht gestartet';
    message='Starte den SBX-Dienst außerhalb des Launchers und wiederhole anschließend die Prüfung.';
  } else if(kind==='inventory' && issue.code==='SBX_DAEMON_STATUS_UNKNOWN') {
    title='SBX-Dienst nicht überprüfbar';
    message='Der Status des SBX-Dienstes konnte nicht ermittelt werden. Prüfe, ob der Dienst läuft, und versuche es erneut.';
  } else if (kind==='inventory' && isSbxUnavailable(issue)) {
    message='SBX konnte nicht gestartet werden. Prüfe, ob SBX installiert und über den PATH erreichbar ist, und versuche es erneut.';
  } else if (kind==='inventory' && isDockerUnavailable(issue)) {
    title='Docker nicht erreichbar';
    message='Prüfe, ob Docker läuft und die Verbindung verfügbar ist. Versuche es anschließend erneut.';
  } else if (kind==='inventory' && isInventoryTimeout(issue)) {
    title='Zeitlimit überschritten';
    message='Die Sandbox-Abfrage hat zu lange gedauert. Prüfe, ob SBX erreichbar ist. Versuche es anschließend erneut.';
  } else if (kind==='inventory' && isInvalidInventoryResponse(issue)) {
    title='SBX-Antwort nicht lesbar';
    message='Die Sandbox-Liste konnte nicht verarbeitet werden. Versuche es erneut. Wenn der Fehler bestehen bleibt, prüfe, ob eine neuere Version von SBX oder SBX Launcher verfügbar ist.';
  }
  if (kind==='inventory' && options.hasData && !isSbxUnavailable(issue) && !isSbxVersionUnsupported(issue) && !isSbxVersionUnknown(issue) && !isSbxDaemonError(issue) && !isDockerUnavailable(issue) && !isInventoryTimeout(issue) && !isInvalidInventoryResponse(issue)) message+=' Die zuletzt geladenen Daten bleiben sichtbar.';
  if(['VALIDATION_FAILED','INVALID_SANDBOX_NAME','INVALID_ACTION'].includes(issue.code)) message='Die Eingaben sind ungültig. Prüfe sie anhand der technischen Details und versuche es erneut.';
  return {id,code:issue.code,title,message,...(details ? {details} : {}),...(issue.sbxPath?{sbxPath:issue.sbxPath}:{}),sequence:options.sequence??nextFailureSequence()};
}
