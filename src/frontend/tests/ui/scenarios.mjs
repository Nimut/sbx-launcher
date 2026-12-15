import assert from 'node:assert/strict';

const search=page=>page.getByRole('textbox',{name:'Sandboxes suchen'});
const select=async(page,name='web-portal')=>{
  const row=page.locator('.sandbox').filter({has:page.locator('.sandbox-name').filter({hasText:name})});
  await row.click();
  await page.waitForFunction(name=>document.querySelector('.details').textContent.includes(name),name);
};
const refresh=page=>page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
const failure=async(page,patch)=>page.evaluate(patch=>Object.assign(window.__SBX_SCREENSHOTS__.failures,patch),patch);
const error=async(page,pattern)=>page.waitForFunction(pattern=>[...document.querySelectorAll('[role="alert"],.alert,footer [role="status"]')].some(element=>new RegExp(pattern,'i').test(element.textContent)),pattern);
const nav=(page,label)=>page.locator('.sidebar .nav').filter({hasText:label}).first().click();
const editName=async page=>{
  await select(page);
  await page.getByLabel('Anzeigename',{exact:true}).fill('Kundenportal – überarbeitet');
};
const save=page=>page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
const newGroup=async page=>{
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill('Neues Projekt');
};

export const cases=[
  {id:'01-overview',title:'Alle Sandboxes',run:page=>select(page)},
  {id:'02-favorites',title:'Favoriten',run:page=>nav(page,'Favoriten')},
  {id:'03-ungrouped',title:'Ohne Gruppe',run:page=>nav(page,'Ohne Gruppe')},
  {id:'04-group',title:'Gruppe',run:page=>nav(page,'Web')},
  {id:'05-subgroup',title:'Untergruppe',requires:'nestedGroups',run:page=>page.getByRole('button',{name:'Web › Backend',exact:true}).click()},
  {id:'06-collapsed-group',title:'Eingeklappte Gruppe',run:page=>page.locator('.section-title').filter({hasText:'Web'}).first().click()},
  {id:'07-search-results',title:'Suche mit Treffern',run:async page=>{await search(page).fill('Kundenportal');await page.waitForFunction(()=>document.querySelectorAll('.sandbox').length===1);}},
  {id:'08-search-no-results',title:'Suche ohne Treffer',run:async page=>{await search(page).fill('nicht-vorhanden');await page.getByRole('heading',{name:'Keine Treffer',exact:true}).waitFor();}},
  {id:'09-empty-inventory',title:'Keine Sandboxes',options:{empty:true}},
  {id:'10-empty-groups',title:'Leere Gruppen',options:{emptyGroups:true}},
  {id:'11-no-favorites',title:'Keine Favoriten',options:{noFavorites:true},run:page=>nav(page,'Favoriten')},
  {id:'12-running-details',title:'Details einer laufenden Sandbox',run:page=>select(page)},
  {id:'13-stopped-details',title:'Details einer gestoppten Sandbox',run:page=>select(page,'launcher-dev')},
  {id:'14-other-status',title:'Weiterer Status',run:page=>select(page,'prototype')},
  {id:'15-unknown-status',title:'Unbekannter Status',run:page=>select(page,'unknown-state')},
  {id:'16-new-group',title:'Neue Gruppe',run:newGroup},
  {id:'17-new-subgroup',title:'Neue Untergruppe',requires:'nestedGroups',run:async page=>{await nav(page,'Web');await newGroup(page);}},
  {id:'18-group-editing',title:'Gruppen bearbeiten',requires:'groupEditing',run:page=>page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click()},
  {id:'19-delete-confirmation',title:'Gruppe zum Löschen markieren',requires:'groupEditing',run:async page=>{await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();await page.getByRole('button',{name:'Gruppe Web löschen',exact:true}).click();}},
  {id:'20-unsaved-organization',title:'Ungespeicherte Organisationsänderungen',run:async page=>{await editName(page);await page.locator('.editor textarea').fill('Neue Notiz, noch nicht gespeichert.');}},
  {id:'21-saved-organization',title:'Organisation gespeichert',run:async page=>{await editName(page);await save(page);await page.waitForFunction(()=>document.querySelector('footer').textContent.includes('Gespeichert'));}},
  {id:'22-sidebar-hidden',title:'Ausgeblendete Seitenleiste',run:page=>page.getByRole('button',{name:'Seitenleiste umschalten',exact:true}).click()},
  {id:'23-stacked-details',title:'Details unterhalb der Liste',requires:'resizableColumns',viewport:{width:800,height:1100},options:{longNames:true},run:async page=>{await select(page);await page.waitForSelector('.app.details-below');}},
  {id:'24-long-names',title:'Lange Anzeigenamen',options:{longNames:true},run:page=>select(page)},
  {id:'25-loading',title:'Liste wird geladen',options:{loading:true},loading:true},
  {id:'26-action-pending',title:'Terminalstart wird angefordert',run:async page=>{await select(page);await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.busy=true;});await page.getByRole('button',{name:'Öffnen',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.launch-buttons .primary').disabled);}},
  {id:'27-refresh-success',title:'Erfolgreiche Aktualisierung',run:async(page,features)=>{await refresh(page);if(features.feedback)await page.waitForSelector('.feedback-success-icon');}},
  {id:'28-command-copied',title:'Startbefehl kopiert',run:async page=>{await select(page);await page.getByRole('button',{name:'Startbefehl kopieren',exact:true}).click();await page.waitForFunction(()=>document.querySelector('footer').textContent.includes('Kopiert'));}},
  {id:'29-shell-requested',title:'Shellstart angefordert',run:async page=>{await select(page);await page.getByRole('button',{name:'Linux-Shell',exact:true}).click();await page.waitForFunction(()=>document.querySelector('footer').textContent.includes('angefordert'));}},
  {id:'error-01-sbx-missing',title:'SBX nicht gefunden',error:true,options:{failures:{inventory:'missing'}},run:page=>error(page,'Aktualisierung fehlgeschlagen|JSON-Abfrage')},
  {id:'error-02-timeout',title:'Zeitlimit bei der Listenabfrage',error:true,options:{failures:{inventory:'timeout'}},run:page=>error(page,'Aktualisierung fehlgeschlagen|Zeitlimit')},
  {id:'error-03-invalid-output',title:'Ungültige CLI-Antwort',error:true,options:{failures:{inventory:'invalid'}},run:page=>error(page,'Aktualisierung fehlgeschlagen|SBX-Antwort nicht lesbar|Ungültiges sbx-JSON')},
  {id:'error-04-docker-unavailable',title:'Docker nicht erreichbar',error:true,options:{failures:{inventory:'daemon'}},run:page=>error(page,'Aktualisierung fehlgeschlagen|Docker ist nicht erreichbar')},
  {id:'error-05-cached-inventory',title:'Docker nicht erreichbar mit vorhandenen Daten',error:true,run:async page=>{await select(page);await failure(page,{inventory:'daemon'});await refresh(page);await error(page,'Aktualisierung fehlgeschlagen|Docker nicht erreichbar|Docker ist nicht erreichbar');assert.ok(await page.locator('.sandbox').count()>0);}},
  {id:'error-06-preferences-invalid',title:'Beschädigte Einstellungen',error:true,options:{failures:{preferences:'invalid'}},run:page=>error(page,'Einstellungen')},
  {id:'error-07-preferences-unreadable',title:'Einstellungen nicht lesbar',error:true,options:{failures:{preferences:'read'}},run:page=>error(page,'Einstellungen')},
  {id:'error-08-save-organization',title:'Organisation kann nicht gespeichert werden',error:true,options:{failures:{save:true}},run:async page=>{await editName(page);await save(page);await error(page,'Speichern fehlgeschlagen|Datei konnte nicht ersetzt werden');}},
  {id:'error-09-save-group',title:'Gruppe kann nicht gespeichert werden',error:true,options:{failures:{save:true}},run:async page=>{await newGroup(page);await page.locator('.group-form button').click();await error(page,'Gruppe nicht gespeichert|Speichern fehlgeschlagen|Datei konnte nicht ersetzt werden');}},
  {id:'error-10-duplicate-group',title:'Gruppenname bereits vergeben',error:true,requires:'duplicateGroupError',run:async page=>{await newGroup(page);await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill('Web');await page.locator('.group-form button').click();await error(page,'Gruppe bereits vorhanden|bereits vergeben');}},
  {id:'error-11-terminal-start',title:'Terminal kann nicht geöffnet werden',error:true,options:{failures:{launch:true}},run:async page=>{await select(page);await page.getByRole('button',{name:'Öffnen',exact:true}).click();await error(page,'Terminalstart fehlgeschlagen');}},
  {id:'error-12-shell-start',title:'Shell kann nicht geöffnet werden',error:true,options:{failures:{launch:true}},run:async page=>{await select(page);await page.getByRole('button',{name:'Linux-Shell',exact:true}).click();await error(page,'Shellstart fehlgeschlagen|Terminalstart fehlgeschlagen');}},
  {id:'error-13-sandbox-removed',title:'Sandbox inzwischen entfernt',error:true,options:{failures:{launch:'removed'}},run:async page=>{await select(page);await page.getByRole('button',{name:'Öffnen',exact:true}).click();await error(page,'Sandbox nicht mehr verfügbar|Terminalstart fehlgeschlagen|Sandbox existiert nicht mehr');}},
  {id:'error-14-clipboard',title:'Zwischenablage nicht verfügbar',error:true,options:{failures:{clipboard:true}},run:async page=>{await select(page);await page.getByRole('button',{name:'Startbefehl kopieren',exact:true}).click();await error(page,'Kopieren fehlgeschlagen|Zwischenablage konnte nicht geöffnet werden');}},
  {id:'error-27-shell-clipboard',title:'Shell-Befehl kann nicht kopiert werden',requires:'compactClipboardFeedback',error:true,options:{failures:{clipboard:true}},run:async page=>{await select(page);await page.getByRole('button',{name:'Shell-Befehl kopieren',exact:true}).click();await error(page,'Kopieren fehlgeschlagen');}},
  {id:'error-15-theme-save',title:'Darstellung kann nicht gespeichert werden',error:true,requires:'lightTheme',run:async page=>{await failure(page,{viewSave:true});await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();await error(page,'Darstellung');await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();await error(page,'Darstellung');}},
  {id:'error-16-window-theme',title:'Fensterrahmen nicht angepasst',error:true,requires:'windowTheme',options:{failures:{windowTheme:true}},run:page=>error(page,'Fensterdarstellung|Fensterrahmen')},
  {id:'error-17-columns-save',title:'Spaltengrößen können nicht gespeichert werden',error:true,requires:'resizableColumns',run:async page=>{await failure(page,{viewSave:true});await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();await page.keyboard.press('ArrowRight');await error(page,'Spaltengrößen');}},
  {id:'error-28-stacked-columns-save',title:'Höhe der Detailansicht kann nicht gespeichert werden',error:true,requires:'columnWriteFeedback',viewport:{width:800,height:1100},options:{longNames:true},run:async page=>{await select(page);await page.waitForSelector('.app.details-below');await failure(page,{viewSave:true});await page.getByRole('separator',{name:'Höhe der Detailansicht',exact:true}).focus();await page.keyboard.press('ArrowUp');await error(page,'Spaltengrößen');}},
  {id:'error-18-multiple-errors',title:'Mehrere aktive Fehler',error:true,requires:'feedback',options:{failures:{windowTheme:true}},run:async page=>{await error(page,'Fensterdarstellung|Fensterrahmen');await failure(page,{viewSave:true});await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();await page.keyboard.press('ArrowRight');await error(page,'Spaltengrößen');await failure(page,{inventory:'daemon'});await refresh(page);await error(page,'Docker nicht erreichbar|Docker ist nicht erreichbar');await page.waitForFunction(()=>document.querySelectorAll('.feedback').length>=3);}},
  {id:'error-29-newest-errors-first',title:'Neuer Fehler oberhalb bereits vorhandener Fehler',error:true,requires:'stableErrorOrder',options:{failures:{windowTheme:true}},run:async(page,features)=>{await cases.find(scenario=>scenario.id==='error-18-multiple-errors').run(page,features);await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();await error(page,'Darstellung nicht gespeichert');await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.main > .feedback')?.id==='theme-feedback');}},
  {id:'error-19-initial-theme-save',title:'Fehler beim erstmaligen Speichern des Themes',error:true,requires:'unifiedPreferences',options:{noSavedTheme:true,failures:{viewSave:true}},run:page=>error(page,'Einstellungen nicht geladen|Darstellung nicht gespeichert')},
  {id:'error-20-preferences-and-inventory',title:'Einstellungen und Sandbox-Liste nicht verfügbar',error:true,requires:'feedback',options:{failures:{preferences:'read',inventory:'missing'}},run:async page=>{await error(page,'Einstellungen nicht geladen|Einstellungen nicht lesbar');await page.waitForFunction(()=>document.querySelectorAll('.feedback').length>=2);}},
  {id:'error-21-delete-group',title:'Gruppe kann nicht gelöscht werden',error:true,requires:'groupEditing',options:{failures:{save:true}},run:async page=>{await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();await page.getByRole('button',{name:'Gruppe Web löschen',exact:true}).click();await page.locator('.group-delete[data-confirm-delete]').click();await error(page,'Gruppe nicht gelöscht|Speichern fehlgeschlagen|Datei konnte nicht ersetzt werden');}},
  {id:'error-30-hidden-sidebar-delete',title:'Gruppen-Löschfehler bei ausgeblendeter Seitenleiste',error:true,requires:'groupDeleteFeedback',options:{failures:{save:true}},run:async(page,features)=>{await cases.find(scenario=>scenario.id==='error-21-delete-group').run(page,features);await page.getByRole('button',{name:'Seitenleiste umschalten',exact:true}).click();}},
  {id:'error-31-sbx-version-unsupported',title:'SBX-Version unterhalb der Mindestversion',error:true,requires:'minimumSbxVersion',options:{failures:{inventory:'versionUnsupported'}},run:page=>error(page,'SBX-Version nicht unterstützt')},
  {id:'error-32-sbx-version-unknown',title:'SBX-Version kann nicht ermittelt werden',error:true,requires:'minimumSbxVersion',options:{failures:{inventory:'versionUnknown'}},run:page=>error(page,'SBX-Version nicht ermittelt')},
  {id:'error-22-sbx-missing-with-data',title:'SBX nicht gefunden mit vorhandenen Daten',error:true,requires:'hideUnavailableSbx',run:async page=>{await select(page);await failure(page,{inventory:'missing'});await refresh(page);await error(page,'Aktualisierung fehlgeschlagen');}},
  {id:'error-23-cached-timeout',title:'Zeitlimit mit zuvor geladenen Daten',error:true,requires:'suspendInventoryOnTimeout',run:async page=>{await select(page);await failure(page,{inventory:'timeout'});await refresh(page);await error(page,'Zeitlimit überschritten');}},
  {id:'error-24-cached-invalid-output',title:'Ungültige CLI-Antwort mit zuvor geladenen Daten',error:true,requires:'suspendInventoryOnInvalidResponse',run:async page=>{await select(page);await failure(page,{inventory:'invalid'});await refresh(page);await error(page,'SBX-Antwort nicht lesbar');}},
  {id:'error-25-cached-preferences-invalid',title:'Beschädigte Einstellungen nach erfolgreichem Laden',error:true,requires:'recreatePreferences',run:async page=>{await editName(page);await failure(page,{preferences:'invalid'});await save(page);await error(page,'Einstellungen beschädigt');}},
  {id:'error-26-cached-preferences-unreadable',title:'Einstellungen nach erfolgreichem Laden nicht lesbar',error:true,requires:'blockUnreadablePreferences',run:async page=>{await editName(page);await failure(page,{preferences:'read'});await save(page);await error(page,'Einstellungen nicht lesbar');}},
  {id:'30-retry-success',title:'Erfolgreiche Wiederholung nach Ladefehler',requires:'feedback',options:{failures:{inventory:'missing'}},run:async page=>{await error(page,'Aktualisierung fehlgeschlagen');await failure(page,{inventory:null});await page.locator('#inventory-feedback .retry').click();await page.waitForSelector('.feedback-success-icon');assert.equal(await page.locator('#inventory-feedback').count(),0);}},
  {id:'31-shared-group-names',title:'Gleichnamige Gruppen in verschiedenen Zweigen',requires:'scopedGroupNames',options:{sharedGroupNames:true},run:page=>select(page,'launcher-dev')},
];
