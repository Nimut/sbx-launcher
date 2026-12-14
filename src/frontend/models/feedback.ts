export type FailureKind = 'inventory' | 'preferences' | 'recreate' | 'organization' | 'group-create' | 'group-delete' | 'save' | 'terminal' | 'shell' | 'sandbox-missing' | 'clipboard' | 'theme' | 'window' | 'columns' | 'group-name';
export type FeedbackError = {id:FailureKind;title:string;message:string;details?:string;sequence:number};

let failureSequence=0;
export function nextFailureSequence():number {return ++failureSequence;}

export function keepFailureOrder(error:FeedbackError,previous:FeedbackError|null|undefined):FeedbackError {
  return previous?.id===error.id?{...error,sequence:previous.sequence}:error;
}

export function errorDetails(cause:unknown):string {
  if (cause == null) return '';
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause.trim();
  try { return JSON.stringify(cause) ?? String(cause); }
  catch { return String(cause); }
}

export function isSbxUnavailable(cause:unknown):boolean {
  return /sbx (?:wurde nicht gefunden|konnte nicht gestartet werden)/i.test(errorDetails(cause));
}

export function isDockerUnavailable(cause:unknown):boolean {
  return /docker[^\n]*(?:nicht erreichbar|nicht verfügbar|läuft nicht|not running|unavailable)|(?:cannot|could not|failed to) connect to (?:the )?docker (?:daemon|engine)/i.test(errorDetails(cause));
}

export function isInventoryTimeout(cause:unknown):boolean {
  return /Zeitlimit für sbx ls erreicht|sbx[^\n]*(?:timed out|timeout)/i.test(errorDetails(cause));
}

export function isInvalidInventoryResponse(cause:unknown):boolean {
  return /Ungültiges sbx-JSON|Unbekanntes sbx-Listenformat|Nicht unterstützter Sandbox-Name|Unerwartete Ausgabe von sbx ls -q/i.test(errorDetails(cause));
}

export function isInvalidPreferences(cause:unknown):boolean {
  return /settings\.json ist ungültig:/i.test(errorDetails(cause));
}

export function isPreferencesReadError(cause:unknown):boolean {
  return /settings\.json konnte nicht gelesen werden:/i.test(errorDetails(cause));
}

export function failure(kind:FailureKind,cause?:unknown,options:{hasData?:boolean;sequence?:number}={}):FeedbackError {
  const details=errorDetails(cause);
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
    'group-name':['Gruppe bereits vorhanden','Dieser Gruppenname ist bereits vergeben. Wähle einen anderen Namen.'],
  };
  const id=(kind==='terminal'||kind==='shell')&&/Sandbox existiert nicht mehr/i.test(details)?'sandbox-missing':kind;
  let [title,message]=messages[id];
  if (kind==='preferences' && isInvalidPreferences(cause)) {
    title='Einstellungen beschädigt';
    message='Die gespeicherten Einstellungen sind ungültig. Korrigiere die Datei anhand der technischen Details oder erstelle eine neue. Versuche es anschließend erneut.';
  } else if (kind==='preferences' && isPreferencesReadError(cause)) {
    title='Einstellungen nicht lesbar';
    message='Die gespeicherten Einstellungen konnten nicht gelesen werden. Prüfe die Zugriffsrechte auf die Datei und das Datenverzeichnis. Versuche es anschließend erneut.';
  }
  if (kind==='inventory' && isSbxUnavailable(cause)) {
    message='SBX konnte nicht gestartet werden. Prüfe, ob SBX installiert und über den PATH erreichbar ist, und versuche es erneut.';
  } else if (kind==='inventory' && isDockerUnavailable(cause)) {
    title='Docker nicht erreichbar';
    message='Prüfe, ob Docker läuft und die Verbindung verfügbar ist. Versuche es anschließend erneut.';
  } else if (kind==='inventory' && isInventoryTimeout(cause)) {
    title='Zeitlimit überschritten';
    message='Die Sandbox-Abfrage hat zu lange gedauert. Prüfe, ob SBX erreichbar ist. Versuche es anschließend erneut.';
  } else if (kind==='inventory' && isInvalidInventoryResponse(cause)) {
    title='SBX-Antwort nicht lesbar';
    message='Die Sandbox-Liste konnte nicht verarbeitet werden. Versuche es erneut. Wenn der Fehler bestehen bleibt, prüfe, ob eine neuere Version von SBX oder SBX Launcher verfügbar ist.';
  }
  if (kind==='inventory' && options.hasData && !isSbxUnavailable(cause) && !isDockerUnavailable(cause) && !isInventoryTimeout(cause) && !isInvalidInventoryResponse(cause)) message+=' Die zuletzt geladenen Daten bleiben sichtbar.';
  return {id,title,message,...(details ? {details} : {}),sequence:options.sequence??nextFailureSequence()};
}
