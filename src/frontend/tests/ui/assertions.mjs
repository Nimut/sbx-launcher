import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {fixtureData} from './fixtures.mjs';
import compatibility from '../../../sbx-compatibility.json' with {type:'json'};

const inventory=fixtureData.responses.inventory;
const original=fixtureData.responses.load_preferences;
const expectedTitles={
  1:'Aktualisierung fehlgeschlagen',2:'Aktualisierung fehlgeschlagen',3:'Aktualisierung fehlgeschlagen',4:'Aktualisierung fehlgeschlagen',5:'Aktualisierung fehlgeschlagen',
  6:'Einstellungen nicht geladen',7:'Einstellungen nicht geladen',8:'Speichern fehlgeschlagen',9:'Speichern fehlgeschlagen',10:'Gruppe bereits vorhanden',
  11:'Terminalstart fehlgeschlagen',12:'Shellstart fehlgeschlagen',13:'Terminalstart fehlgeschlagen',14:'Kopieren fehlgeschlagen',15:'Darstellung nicht gespeichert',
  16:'Fensterdarstellung nicht angepasst',17:'Spaltengrößen nicht gespeichert',21:'Speichern fehlgeschlagen',27:'Kopieren fehlgeschlagen',28:'Spaltengrößen nicht gespeichert',
};

export async function assertHealthyPage(page,{features,theme,runtimeErrors}){
  if(features.lightTheme)await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  assert.deepEqual(runtimeErrors,[],'Unexpected frontend runtime errors');
  assert.deepEqual(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.unexpected),[],'Unexpected IPC commands');
  assert.equal(await page.evaluate(()=>[...document.images].every(image=>image.complete&&image.naturalWidth>0)),true,'Images must load successfully');
}

async function assertDataUnavailable(page,feedbackId='inventory-feedback'){
  await expect(page.locator(`.main #${feedbackId}`)).toBeVisible();
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(page.locator('#details')).toBeVisible();
  await expect(page.locator('.sidebar-group:visible')).toHaveCount(0);
  await expect(page.locator('.groups-heading')).toBeHidden();
  await expect(page.locator('.group-section:visible')).toHaveCount(0);
  await expect(page.locator('.sandbox:visible')).toHaveCount(0);
  await expect(page.locator('.search')).toBeHidden();
  await expect(page.locator('.detail-top')).toBeHidden();
  await expect(page.locator('.detail-body')).toBeHidden();
  await expect(page.locator('.details .empty')).toBeVisible();
  await expect(page.locator('.heading p')).toBeHidden();
  await expect(page.locator('.sidebar-foot')).toBeHidden();
  await expect(page.locator(`#${feedbackId} .retry`)).toHaveText('Erneut prüfen');
  await expect(page.locator(`#${feedbackId} .feedback-message`)).not.toContainText('zuletzt geladenen Daten');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertSbxUnavailable(page){
  await assertDataUnavailable(page);
  await expect(page.locator('#inventory-feedback .feedback-message')).toContainText('SBX installiert');
  await expect(page.locator('#inventory-feedback pre')).toHaveText(fixtureData.errors.inventory.missing.message);
}

export async function assertSbxVersionFailure(page,variant){
  await assertDataUnavailable(page);
  const feedback=page.locator('#inventory-feedback');
  await expect(feedback.locator('.feedback-title')).toHaveText(variant==='versionUnsupported'?'SBX-Version nicht unterstützt':'SBX-Version nicht ermittelt');
  await expect(feedback.locator('.feedback-message')).toContainText(`SBX ${compatibility.minimumVersion} oder neuer`);
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.inventory[variant].message);
}

export async function assertDockerUnavailable(page,variant='daemon'){
  await assertDataUnavailable(page);
  await expect(page.locator('#inventory-feedback .feedback-title')).toHaveText('Docker nicht erreichbar');
  await expect(page.locator('#inventory-feedback .feedback-message')).toHaveText('Prüfe, ob Docker läuft und die Verbindung verfügbar ist. Versuche es anschließend erneut.');
  await expect(page.locator('#inventory-feedback pre')).toHaveText(fixtureData.errors.inventory[variant].message);
  await expect(page.locator('footer [role="status"]')).toContainText('Docker nicht erreichbar');
}

async function assertInventoryQueryFailure(page,{hasSnapshot,variant,title,message}){
  const feedback=page.locator('.main #inventory-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText(title);
  await expect(feedback.locator('.feedback-message')).toHaveText(message);
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.inventory[variant].message);
  await expect(feedback.locator('.retry')).toHaveText('Erneut prüfen');
  await expect(page.locator('footer [role="status"]')).toHaveText(title);
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  assert.equal(await feedback.evaluate(element=>Boolean(element.closest('[inert]'))),false);
  if(!hasSnapshot){
    await assertDataUnavailable(page);
    return;
  }
  await assertDataSuspended(page);
}

async function assertDataSuspended(page){
  for(const selector of ['#sidebar','.list','.search','#details','.sidebar-resizer','.details-resizer']){
    const region=page.locator(selector);
    if(selector==='.list'&&await region.locator(':scope > *').count()===0)await expect(region).toBeAttached();
    else await expect(region).toBeVisible();
    await expect(region).toHaveJSProperty('inert',true);
    await expect(region).toHaveAttribute('aria-disabled','true');
    await expect(region).toHaveCSS('filter','grayscale(1)');
    await expect(region).toHaveCSS('opacity','0.5');
  }
  await expect(page.locator('.groups-heading')).toBeVisible();
  await expect(page.locator('.heading p')).toBeVisible();
  if(await page.locator('.detail-body').count())await expect(page.locator('.detail-body')).toBeVisible();
  else await expect(page.locator('.details .empty')).toBeVisible();
}

export async function assertInventoryTimeout(page,{hasSnapshot=false,variant='timeout'}={}){
  await assertInventoryQueryFailure(page,{hasSnapshot,variant,title:'Zeitlimit überschritten',
    message:'Die Sandbox-Abfrage hat zu lange gedauert. Prüfe, ob SBX erreichbar ist. Versuche es anschließend erneut.'});
}

export async function assertInvalidInventoryResponse(page,{hasSnapshot=false,variant='invalid'}={}){
  await assertInventoryQueryFailure(page,{hasSnapshot,variant,title:'SBX-Antwort nicht lesbar',
    message:'Die Sandbox-Liste konnte nicht verarbeitet werden. Versuche es erneut. Wenn der Fehler bestehen bleibt, prüfe, ob eine neuere Version von SBX oder SBX Launcher verfügbar ist.'});
}

export async function assertPreferencesUnreadable(page,{hasSnapshot=false,variant='read'}={}){
  const feedback=page.locator('.main #preferences-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText('Einstellungen nicht lesbar');
  await expect(feedback.locator('.feedback-message')).toHaveText('Die gespeicherten Einstellungen konnten nicht gelesen werden. Prüfe die Zugriffsrechte auf die Datei und das Datenverzeichnis. Versuche es anschließend erneut.');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.load_preferences[variant].message);
  await expect(feedback.locator('.retry')).toHaveText('Erneut prüfen');
  await expect(feedback.getByRole('button',{name:'Einstellungen neu erstellen',exact:true})).toHaveCount(0);
  await expect(page.locator('footer [role="status"]')).toContainText('Einstellungen nicht lesbar');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  assert.equal(await feedback.evaluate(element=>Boolean(element.closest('[inert]'))),false);
  if(hasSnapshot)await assertDataSuspended(page);
  else await assertDataUnavailable(page,'preferences-feedback');
}

export async function assertOrganizationFailure(page,{inEditor=true,name='web-portal'}={}){
  const feedback=page.locator(`[id="organization-feedback-${name}"]`);
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText(inEditor?'Speichern fehlgeschlagen':`Speichern fehlgeschlagen: ${name}`);
  await expect(feedback.locator('.feedback-message')).toHaveText('Die Änderungen konnten nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut. Deine Eingaben bleiben erhalten.');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.save_preferences.message);
  await expect(feedback.locator('.retry')).toHaveText('Erneut versuchen');
  await expect(page.locator('footer [role="status"]')).toContainText('Speichern fehlgeschlagen');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  for(const selector of ['#sidebar','.list','.search','#details']){
    await expect(page.locator(selector)).toHaveJSProperty('inert',false);
    await expect(page.locator(selector)).toHaveCSS('opacity','1');
  }
  if(inEditor){
    await expect(page.locator(`.editor [id="organization-feedback-${name}"]`)).toBeVisible();
    await expect(feedback).toBeInViewport({ratio:1});
    await expect(page.getByRole('textbox',{name:'Anzeigename',exact:true})).toBeEditable();
    await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toBeEditable();
    await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toBeEnabled();
    await expect(page.getByRole('checkbox',{name:'Favorit',exact:true})).toBeEnabled();
    await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeEnabled();
    const position=await feedback.evaluate(element=>{
      const form=element.closest('form');
      return {text:form.querySelector('textarea').getBoundingClientRect().bottom,error:element.getBoundingClientRect().top,
        bottom:element.getBoundingClientRect().bottom,save:form.querySelector('button[type="submit"]').getBoundingClientRect().top};
    });
    assert.ok(position.error>=position.text&&position.bottom<=position.save,'Save feedback belongs between the inputs and the submit button');
  }else await expect(page.locator(`.main [id="organization-feedback-${name}"]`)).toBeVisible();
}

export async function assertGroupCreateFailure(page,{inSidebar=true}={}){
  const feedback=page.locator('#group-create-feedback');
  await expect(feedback).toHaveCount(1);
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText('Gruppe nicht gespeichert');
  await expect(feedback.locator('.feedback-message')).toHaveText('Die Gruppe konnte nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.save_preferences.message);
  await expect(feedback.locator('.retry')).toHaveText('Erneut versuchen');
  await expect(page.locator('footer [role="status"]')).toContainText('Gruppe nicht gespeichert');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  if(inSidebar){
    await expect(page.locator('#sidebar #group-create-feedback')).toBeVisible();
    await expect(feedback).toBeInViewport({ratio:1});
    const position=await feedback.evaluate(element=>{
      const sidebar=element.closest('.sidebar');
      return {heading:sidebar.querySelector('.groups-heading').getBoundingClientRect().bottom,
        top:element.getBoundingClientRect().top,bottom:element.getBoundingClientRect().bottom,
        group:sidebar.querySelector('.sidebar-group')?.getBoundingClientRect().top??null};
    });
    assert.ok(position.heading<=position.top&&(position.group===null||position.bottom<=position.group),'Group creation feedback must precede the group tree');
    await expect(page.getByRole('textbox',{name:'Gruppenname',exact:true})).toBeEditable();
  }else await expect(page.locator('.main #group-create-feedback')).toBeVisible();
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
}

async function assertLaunchFailure(page,{title,message}){
  const feedback=page.locator('#details #action-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText(title);
  await expect(feedback.locator('.feedback-message')).toHaveText(message);
  await expect(feedback.locator('summary')).toHaveText('Technische Details');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.launch_sandbox.unavailable.message);
  await expect(feedback.locator('.retry')).toBeEnabled();
  const position=await feedback.evaluate(element=>({
    bottom:element.getBoundingClientRect().bottom,
    buttons:document.querySelector('.launch-buttons').getBoundingClientRect().top,
  }));
  assert.ok(position.bottom<=position.buttons,'Launch feedback must appear above the launch buttons');
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
  await expect(page.getByRole('textbox',{name:'Sandboxes suchen'})).toBeEditable();
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeEnabled();
  await expect(page.locator('.sandbox.selected')).toBeEnabled();
  await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Linux-Shell',exact:true})).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toBeEditable();
  await expect(page.locator('footer [role="status"]')).toHaveText(title);
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export const assertTerminalFailure=page=>assertLaunchFailure(page,{
  title:'Terminalstart fehlgeschlagen',
  message:'Die Sandbox konnte nicht im Terminal geöffnet werden. Prüfe, ob SBX und ein unterstütztes Terminal verfügbar sind. Versuche es anschließend erneut.',
});

export const assertShellFailure=page=>assertLaunchFailure(page,{
  title:'Shellstart fehlgeschlagen',
  message:'Die Linux-Shell konnte nicht geöffnet werden. Prüfe, ob SBX und ein unterstütztes Terminal verfügbar sind. Versuche es anschließend erneut.',
});

export async function assertMissingSandbox(page,{name='web-portal',inDetails=true}={}){
  const feedback=page.locator(`[id="sandbox-missing-feedback-${name}"]`);
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText(inDetails?'Sandbox nicht mehr verfügbar':`Sandbox nicht mehr verfügbar: ${name}`);
  await expect(feedback.locator('.feedback-message')).toHaveText('Diese Sandbox ist nicht mehr verfügbar. Aktualisiere die Liste und wähle eine vorhandene Sandbox aus.');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.launch_sandbox.removed.message);
  await expect(feedback.locator('.retry')).toHaveText('Liste aktualisieren');
  await expect(feedback.locator('.retry')).toBeEnabled();
  if(inDetails){
    await expect(page.locator('#details').locator(feedback)).toBeVisible();
    const position=await feedback.evaluate(element=>({
      bottom:element.getBoundingClientRect().bottom,
      buttons:document.querySelector('.launch-buttons').getBoundingClientRect().top,
    }));
    assert.ok(position.bottom<=position.buttons,'Missing sandbox feedback must appear above the launch buttons');
    await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Linux-Shell',exact:true})).toBeDisabled();
  }else await expect(page.locator('.main').locator(feedback)).toBeVisible();
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'Sandboxes suchen'})).toBeEditable();
  await expect(page.locator('footer [role="status"]')).toContainText('Sandbox nicht mehr verfügbar');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertClipboardFailure(page,{kind='start',inDetails=true,focused=true}={}){
  const feedback=page.locator('#action-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback).toHaveClass(/compact-feedback/);
  await expect(feedback.locator('.retry,.feedback-actions')).toHaveCount(0);
  await expect(feedback.locator('summary')).toHaveText('Details');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors['plugin:clipboard-manager|write_text'].message);
  if(inDetails){
    await expect(feedback.locator('.feedback-message')).toHaveText('Kopieren fehlgeschlagen. Bitte manuell kopieren.');
    const position=await feedback.evaluate(element=>({
      top:element.getBoundingClientRect().top,bottom:element.getBoundingClientRect().bottom,
      buttons:document.querySelector('.launch-buttons').getBoundingClientRect().bottom,
      commands:document.querySelector('.command-label').getBoundingClientRect().top,
      height:element.getBoundingClientRect().height,
    }));
    assert.ok(position.buttons<=position.top&&position.bottom<=position.commands,'Clipboard feedback must precede the command list');
    if(!await feedback.locator('details').evaluate(element=>element.open))assert.ok(position.height<=78,'Clipboard feedback must remain compact');
    const input=page.getByRole('textbox',{name:kind==='shell'?'Shell-Befehl':'Startbefehl',exact:true});
    await expect(input).toHaveAttribute('aria-describedby','action-feedback');
    if(focused)await expect(input).toBeFocused();
    assert.equal(await input.evaluate(element=>element.selectionStart===0&&element.selectionEnd===element.value.length),true,'The failed command must be selected for manual copying');
  }else{
    await expect(page.locator('.main #action-feedback')).toBeVisible();
    await expect(feedback.locator('.feedback-title')).toContainText(`web-portal (${kind==='shell'?'Shell-Befehl':'Startbefehl'})`);
    const position=await feedback.evaluate(element=>({bottom:element.getBoundingClientRect().bottom,list:document.querySelector('.list').getBoundingClientRect().top}));
    assert.ok(position.bottom<=position.list,'Clipboard feedback must precede the sandbox list after a selection change');
  }
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Startbefehl kopieren',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Shell-Befehl kopieren',exact:true})).toBeEnabled();
  await expect(page.locator('footer [role="status"]')).toContainText('Kopieren fehlgeschlagen');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertThemeWriteFailure(page){
  const feedback=page.locator('.main #theme-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText('Darstellung nicht gespeichert');
  await expect(feedback.locator('.feedback-message')).toHaveText('Die gewählte Darstellung ist aktiv, konnte aber nicht für den nächsten Start gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.');
  await expect(feedback.locator('summary')).toHaveText('Technische Details');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.save_view_preferences.message);
  await expect(feedback.locator('.retry')).toBeEnabled();
  const position=await feedback.evaluate(element=>({bottom:element.getBoundingClientRect().bottom,list:document.querySelector('.list').getBoundingClientRect().top}));
  assert.ok(position.bottom<=position.list,'Theme write feedback must precede the sandbox list');
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'Sandboxes suchen'})).toBeEditable();
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toBeEditable();
  await expect(page.locator('footer [role="status"]')).toContainText('Darstellung nicht gespeichert');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertWindowFrameFailure(page){
  const feedback=page.locator('.main #window-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText('Fensterrahmen nicht angepasst');
  await expect(feedback.locator('.feedback-message')).toHaveText('Die gewählte Darstellung ist aktiv. Der Fensterrahmen konnte nicht angepasst werden. Versuche es erneut oder starte die App neu.');
  await expect(feedback.locator('summary')).toHaveText('Technische Details');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors['plugin:window|set_theme'].message);
  await expect(feedback.locator('.retry')).toHaveText('Erneut versuchen');
  await expect(feedback.locator('.retry')).toBeEnabled();
  const position=await feedback.evaluate(element=>({bottom:element.getBoundingClientRect().bottom,list:document.querySelector('.list').getBoundingClientRect().top}));
  assert.ok(position.bottom<=position.list,'Window frame feedback must precede the sandbox list');
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'Sandboxes suchen'})).toBeEditable();
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toBeEditable();
  await expect(page.locator('footer [role="status"]')).toContainText('Fensterrahmen nicht angepasst');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertColumnWriteFailure(page){
  const feedback=page.locator('.main #columns-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText('Spaltengrößen nicht gespeichert');
  await expect(feedback.locator('.feedback-message')).toHaveText('Die gewählten Größen gelten für diese Sitzung, konnten aber nicht für den nächsten Start gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.');
  await expect(feedback.locator('summary')).toHaveText('Technische Details');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.save_view_preferences.message);
  await expect(feedback.locator('.retry')).toBeEnabled();
  const position=await feedback.evaluate(element=>({bottom:element.getBoundingClientRect().bottom,list:document.querySelector('.list').getBoundingClientRect().top}));
  assert.ok(position.bottom<=position.list,'Column write feedback must precede the sandbox list');
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
  for(const separator of await page.getByRole('separator').all())await expect(separator).toHaveAttribute('tabindex','0');
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'Sandboxes suchen'})).toBeEditable();
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toBeEditable();
  await expect(page.locator('footer [role="status"]')).toContainText('Spaltengrößen nicht gespeichert');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertCombinedFailures(page,{remaining=['inventory','columns','window'],inventory='daemon'}={}){
  const cards=page.locator('.main > .feedback');
  await expect(cards).toHaveCount(remaining.length);
  await expect.poll(()=>cards.evaluateAll(elements=>elements.map(element=>element.id))).toEqual(remaining.map(id=>`${id}-feedback`));
  const titles={inventory:inventory==='timeout'?'Zeitlimit überschritten':'Docker nicht erreichbar',
    columns:'Spaltengrößen nicht gespeichert',theme:'Darstellung nicht gespeichert',window:'Fensterrahmen nicht angepasst',action:'Terminalstart fehlgeschlagen'};
  const details={inventory:fixtureData.errors.inventory[inventory].message,columns:fixtureData.errors.save_view_preferences.message,
    theme:fixtureData.errors.save_view_preferences.message,window:fixtureData.errors['plugin:window|set_theme'].message,action:fixtureData.errors.launch_sandbox.unavailable.message};
  for(const id of remaining){
    const card=page.locator(`#${id}-feedback`);
    await expect(card).toBeVisible();
    await expect(card.locator('.feedback-title')).toHaveText(titles[id]);
    await expect(card.locator('pre')).toHaveText(details[id]);
    await expect(card.locator('.retry')).toBeEnabled();
    assert.equal(await card.evaluate(element=>Boolean(element.closest('[inert]'))),false,'Each error must remain independently actionable');
  }
  const layout=await cards.evaluateAll(elements=>({
    cards:elements.map(element=>({top:element.getBoundingClientRect().top,bottom:element.getBoundingClientRect().bottom})),
    list:document.querySelector('.list').getClientRects().length?document.querySelector('.list').getBoundingClientRect().top:null,
    beforeList:elements.every(element=>Boolean(element.compareDocumentPosition(document.querySelector('.list'))&Node.DOCUMENT_POSITION_FOLLOWING)),
  }));
  assert.equal(layout.beforeList,true,'Error cards must precede the list');
  for(let index=0;index<layout.cards.length-1;index++){
    assert.ok(layout.cards[index].bottom<=layout.cards[index+1].top,'Error cards must remain stacked');
  }
  if(layout.list!==null&&layout.cards.length)assert.ok(layout.cards.at(-1).bottom<=layout.list,'Error cards must remain above the visible list');
  if(remaining.length){
    await expect(page.locator('footer [role="status"]')).toHaveText(remaining.map(id=>titles[id]).join(' · '));
    await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  }else{
    await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  }
  if(remaining.includes('inventory')){
    if(inventory==='daemon')await assertDockerUnavailable(page);
    else await assertDataSuspended(page);
  }else{
    for(const selector of ['#sidebar','.list','.search','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',false);
    assert.ok(await page.locator('.sandbox:visible').count()>0,'Data must become usable after the blocking error is resolved');
    await expect(page.locator('.detail-top')).toBeVisible();
  }
}

export async function assertGroupDeleteFailure(page,{group='Web',path='Web',sidebarVisible=true}={}){
  const feedback=page.locator(`[id="group-delete-feedback-${encodeURIComponent(group)}"]`);
  await expect(feedback).toBeAttached();
  await expect(feedback.locator('.feedback-title')).toHaveText(`Gruppe nicht gelöscht: ${path}`);
  await expect(feedback.locator('.feedback-message')).toHaveText('Die Gruppe konnte nicht gelöscht werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.');
  await expect(feedback.locator('pre')).toHaveText(fixtureData.errors.save_preferences.message);
  await expect(feedback.locator('summary')).toHaveText('Technische Details');
  await expect(page.locator('.main [id^="group-delete-feedback-"]')).toHaveCount(0);
  assert.equal(await feedback.evaluate(element=>Boolean(element.closest('#sidebar'))),true);
  if(sidebarVisible){
    await expect(feedback).toBeVisible();
    await expect(feedback.locator('.retry')).toBeEnabled();
    const position=await feedback.evaluate(element=>({
      heading:document.querySelector('.groups-heading').getBoundingClientRect().bottom,
      top:element.getBoundingClientRect().top,bottom:element.getBoundingClientRect().bottom,
      tree:document.querySelector('.sidebar-group').getBoundingClientRect().top,
    }));
    assert.ok(position.heading<=position.top&&position.bottom<=position.tree,'Group deletion feedback must stay above the group tree');
  }else await expect(feedback).toBeHidden();
  await expect(page.locator('footer [role="status"]')).toContainText(`Gruppe nicht gelöscht: ${path}`);
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function assertGroupNameConflict(page){
  const feedback=page.locator('#sidebar #group-create-feedback');
  const input=page.getByRole('textbox',{name:'Gruppenname',exact:true});
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-title')).toHaveText('Gruppe bereits vorhanden');
  await expect(feedback.locator('.feedback-message')).toHaveText('Dieser Gruppenname ist bereits vergeben. Wähle einen anderen Namen.');
  await expect(feedback.locator('details,.retry')).toHaveCount(0);
  await expect(input).toHaveAttribute('aria-invalid','true');
  await expect(input).toHaveAttribute('aria-describedby','group-create-feedback');
  await expect(input).toBeFocused();
  const colors=await input.evaluate(element=>({
    border:getComputedStyle(element).borderTopColor,
    error:getComputedStyle(document.querySelector('#group-create-feedback .feedback-icon')).color,
  }));
  assert.equal(colors.border,colors.error);
  const position=await feedback.evaluate(element=>({
    bottom:element.getBoundingClientRect().bottom,
    group:document.querySelector('.sidebar-group')?.getBoundingClientRect().top??null,
  }));
  assert.ok(position.group===null||position.bottom<=position.group,'Duplicate-name feedback must precede the group tree');
  await expect(page.locator('footer [role="status"]')).toContainText('Gruppe bereits vorhanden');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
}

export async function verifyScenario(page,{scenario,features,theme,runtimeErrors}){
  const rows=page.locator('.sandbox');
  const status=page.locator('footer [role="status"]');
  const heading=page.locator('.main h1');
  const search=page.getByRole('textbox',{name:'Sandboxes suchen'});
  const id=scenario.id;
  const number=Number(id.split('-')[0]);
  if(!scenario.error){
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    if(features.feedback)await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
  }
  switch(number){
    case 1:case 12:
      await expect(heading).toHaveText('Alle Sandboxes');
      await expect(rows).toHaveCount(inventory.length);
      await expect(page.locator('.details h2')).toHaveText(original.entries['web-portal'].label);
      await expect(page.locator('.details .status')).toHaveText('Läuft');
      if(features.compactStatuses){
        const dot=rows.filter({hasText:'web-portal'}).getByRole('img',{name:'Status: Läuft',exact:true});
        await expect(dot).toHaveAttribute('title','Läuft');await expect(dot).toHaveText('');
        await expect(dot.locator('i')).toHaveCSS('background-color','rgb(47, 136, 92)');
        await expect(page.locator('.details .status.compact')).toHaveCount(0);
      }
      break;
    case 2:await expect(heading).toHaveText('Favoriten');await expect(rows).toHaveCount(2);break;
    case 3:await expect(heading).toHaveText('Ohne Gruppe');await expect(rows).toHaveCount(2);break;
    case 4:await expect(heading).toHaveText('Web');await expect(rows).toHaveCount(features.nestedGroups?3:2);break;
    case 5:await expect(heading).toHaveText('Web › Backend');await expect(rows).toHaveCount(1);await expect(rows).toContainText('api-service');break;
    case 6:await expect(rows.filter({hasText:'web-portal'})).toHaveCount(0);await expect(rows).toHaveCount(features.nestedGroups?3:4);break;
    case 7:await expect(rows).toHaveCount(1);await expect(rows).toContainText('web-portal');break;
    case 8:await expect(rows).toHaveCount(0);await expect(search).toBeVisible();await expect(page.getByRole('heading',{name:'Keine Treffer',exact:true})).toBeVisible();break;
    case 9:await expect(rows).toHaveCount(0);await expect(search).toBeVisible();await expect(page.getByRole('heading',{name:'Keine Sandboxes',exact:true})).toBeVisible();break;
    case 10:await expect(rows).toHaveCount(0);await expect(page.locator('.sidebar .nav').filter({hasText:'Web'})).toBeVisible();break;
    case 11:await expect(heading).toHaveText('Favoriten');await expect(rows).toHaveCount(0);break;
    case 13:await expect(page.locator('.details .status')).toHaveText('Gestoppt');await expect(page.locator('.details h2')).toHaveText(original.entries['launcher-dev'].label);break;
    case 14:await expect(page.locator('.details .status')).toHaveText('Wartet');break;
    case 15:await expect(page.locator('.details .status')).toHaveText('Unbekannt');break;
    case 16:case 17:
      await expect(page.getByRole('textbox',{name:'Gruppenname',exact:true})).toHaveValue('Neues Projekt');
      await expect(page.locator('.group-form button')).toBeEnabled();
      if(number===17)await expect(page.locator('.sidebar .nav.active')).toContainText('Web');
      break;
    case 18:await expect(page.getByRole('button',{name:'Gruppen bearbeiten',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('.group-delete')).toHaveCount(original.groups.length);break;
    case 19:await expect(page.locator('.group-delete[data-confirm-delete]')).toHaveCount(1);await expect(rows).toHaveCount(inventory.length);break;
    case 20:
      await expect(page.getByLabel('Anzeigename',{exact:true})).toHaveValue('Kundenportal – überarbeitet');
      await expect(page.locator('.editor textarea')).toHaveValue('Neue Notiz, noch nicht gespeichert.');
      await expect(page.locator('.editor button')).toBeEnabled();
      assert.equal(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'].label),original.entries['web-portal'].label);
      break;
    case 21:
      await expect(status).toHaveText('Gespeichert.');
      await expect(rows.filter({hasText:'web-portal'})).toContainText('Kundenportal – überarbeitet');
      await expect(page.locator('.editor button')).toBeDisabled();
      assert.equal(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'].label),'Kundenportal – überarbeitet');
      break;
    case 22:await expect(page.locator('.sidebar')).toBeHidden();await expect(page.locator('.app')).toHaveClass(/sidebar-hidden/);break;
    case 23:{
      await expect(page.locator('.app')).toHaveClass(/details-below/);
      const positions=await page.evaluate(()=>({main:document.querySelector('.main').getBoundingClientRect().bottom,detail:document.querySelector('.details').getBoundingClientRect().top}));
      assert.ok(positions.detail>=positions.main,'Details must be below the list');break;
    }
    case 24:await expect(page.locator('.details h2')).toHaveText(fixtureData.variants.longNames.label);break;
    case 25:
      await expect(page.locator('p.empty')).toHaveText('Sandboxes werden geladen …');await expect(rows).toHaveCount(0);
      if(features.feedback){await expect(status).toHaveText('Sandboxes werden aktualisiert …');await expect(page.locator('.feedback-success-icon')).toHaveCount(0);}
      break;
    case 26:
      await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeDisabled();
      if(features.feedback){await expect(status).toHaveText('Vorgang wird ausgeführt …');await expect(page.locator('.feedback-success-icon')).toHaveCount(0);}
      break;
    case 27:case 30:
      await expect(status).toHaveText(/^Aktualisiert /);
      if(features.feedback)await expect(page.locator('.feedback-success-icon')).toHaveCSS('color','rgb(47, 136, 92)');
      break;
    case 28:
      await expect(status).toHaveText('Kopiert.');
      await expect(page.getByRole('textbox',{name:'Startbefehl',exact:true})).toHaveValue('sbx run --name web-portal');
      assert.ok(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.includes('plugin:clipboard-manager|write_text')));break;
    case 29:{
      await expect(status).toHaveText(features.shellFeedbackAboveButtons?'Shellstart angefordert.':'Terminalstart angefordert.');
      if(features.shellFeedbackAboveButtons)await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
      const request=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.findLast(request=>request.command==='launch_sandbox'));
      assert.deepEqual(request.args,{name:'web-portal',kind:'shell'});break;
    }
    case 31:{
      const group=fixtureData.variants.sharedGroup;
      await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toBeVisible();
      await expect(page.getByRole('button',{name:'Desktop › Backend',exact:true})).toBeVisible();
      await expect(page.locator('.sidebar .group-label').filter({hasText:/^Backend$/})).toHaveCount(2);
      await expect(page.locator('.details .meta').filter({hasText:'Gruppe'}).locator('strong')).toHaveText('Desktop › Backend');
      await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue(group.id);
      await expect(page.locator('.editor option').filter({hasText:'Desktop › Backend'})).toHaveCount(1);
      await expect(page.locator('.editor option').filter({hasText:'Web › Backend'})).toHaveCount(1);
      break;
    }
  }
  if(features.detailHeader&&[1,12,24].includes(number)){
    await expect(page.locator('.detail-name h2')).toHaveCSS('font-size','21px');
    await expect(page.locator('.detail-name p')).toHaveCSS('font-size','13px');
    await expect(page.locator('.detail-icon')).toHaveCSS('width','47px');
    const geometry=await page.evaluate(()=>{
      const rect=selector=>document.querySelector(selector).getBoundingClientRect();
      const icon=rect('.detail-icon'),name=rect('.detail-name'),status=rect('.detail-status'),header=rect('.detail-top');
      return {horizontal:name.left-icon.right,vertical:status.top-Math.max(name.bottom,icon.bottom),bottom:header.bottom-1-status.bottom,aligned:status.left===icon.left};
    });
    for(const gap of [geometry.horizontal,geometry.vertical,geometry.bottom])assert.ok(Math.abs(gap-12)<0.1,'Detail header gaps must remain 12px');
    assert.equal(geometry.aligned,true,'Detail status must stay flush left');
  }
  if(scenario.error){
    const errorNumber=Number(id.split('-')[1]);
    if(features.feedback){
      const notices=page.locator('.feedback');
      await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
      await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
      await expect(status).not.toContainText('Bereit');
      const expectedTitle=features.minimumSbxVersion&&errorNumber===31?'SBX-Version nicht unterstützt'
        :features.minimumSbxVersion&&errorNumber===32?'SBX-Version nicht ermittelt'
        :features.groupDeleteFeedback&&[21,30].includes(errorNumber)?'Gruppe nicht gelöscht'
        :features.windowFrameFeedback&&errorNumber===16?'Fensterrahmen nicht angepasst'
        :features.missingSandboxFeedback&&errorNumber===13?'Sandbox nicht mehr verfügbar'
        :features.groupCreateFeedback&&errorNumber===9?'Gruppe nicht gespeichert'
        :features.blockUnreadablePreferences&&[7,26].includes(errorNumber)?'Einstellungen nicht lesbar'
        :features.suspendInventoryOnTimeout&&[2,23].includes(errorNumber)?'Zeitlimit überschritten'
        :features.recreatePreferences&&[6,25].includes(errorNumber)?'Einstellungen beschädigt'
        :features.suspendInventoryOnInvalidResponse&&[3,24].includes(errorNumber)?'SBX-Antwort nicht lesbar'
        :features.hideUnavailableDocker&&[4,5].includes(errorNumber)?'Docker nicht erreichbar':expectedTitles[errorNumber];
      if(expectedTitle)await expect(status).toContainText(expectedTitle);
      if(features.minimumSbxVersion&&[31,32].includes(errorNumber))await assertSbxVersionFailure(page,errorNumber===31?'versionUnsupported':'versionUnknown');
      if([1,2,3,4,5].includes(errorNumber)){
        await expect(page.locator('#inventory-feedback')).toBeVisible();
        const variant=errorNumber===5?'daemon':scenario.options.failures.inventory;
        await expect(page.locator('#inventory-feedback pre')).toHaveText(fixtureData.errors.inventory[variant].message);
        await expect(rows).toHaveCount(errorNumber===5?inventory.length:0);
        if(errorNumber===5){
          if(features.hideUnavailableDocker)await expect(search).toBeHidden();
          else{await expect(search).toBeVisible();await expect(page.locator('#inventory-feedback .feedback-message')).toContainText('zuletzt geladenen Daten');}
        }
        else await expect(search).toHaveCount(0);
      }
      if([6,7].includes(errorNumber)){
        await expect(page.locator('#preferences-feedback')).toBeVisible();
        const diagnostic=fixtureData.errors.load_preferences[scenario.options.failures.preferences].message;
        await expect(page.locator('#preferences-feedback pre')).toHaveText(diagnostic);
        await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true,includeHidden:true})).toBeDisabled();
        await expect(page.locator('.editor')).toHaveCount(0);
      }
      if(features.recreatePreferences&&[6,25].includes(errorNumber)){
        const notice=page.locator('.main #preferences-feedback');
        await expect(notice.locator('.feedback-title')).toHaveText('Einstellungen beschädigt');
        await expect(notice.locator('.feedback-message')).toHaveText('Die gespeicherten Einstellungen sind ungültig. Korrigiere die Datei anhand der technischen Details oder erstelle eine neue. Versuche es anschließend erneut.');
        await expect(notice.locator('pre')).toHaveText(fixtureData.errors.load_preferences.invalid.message);
        await expect(notice.getByRole('button',{name:'Erneut prüfen',exact:true})).toBeEnabled();
        await expect(notice.getByRole('button',{name:'Einstellungen neu erstellen',exact:true})).toBeEnabled();
        await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeDisabled();
        await expect(rows).toHaveCount(inventory.length);
        await expect(page.locator('.launch-buttons .primary')).toBeEnabled();
        if(errorNumber===25){
          await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
          await expect(page.locator('.details h2')).toHaveText(original.entries['web-portal'].label);
          await expect(page.locator('.editor button')).toBeDisabled();
        }
      }
      if([8,11,12,13,14].includes(errorNumber)&&!(errorNumber===8&&features.organizationFeedback)&&!(errorNumber===13&&features.missingSandboxFeedback))await expect(page.locator('.details #action-feedback')).toBeVisible();
      if(errorNumber===11&&features.terminalFeedbackAboveButtons)await assertTerminalFailure(page);
      if(errorNumber===12&&features.shellFeedbackAboveButtons)await assertShellFailure(page);
      if(features.compactClipboardFeedback&&[14,27].includes(errorNumber))await assertClipboardFailure(page,{kind:errorNumber===27?'shell':'start'});
      if(errorNumber===15&&features.centralThemeWriteError)await assertThemeWriteFailure(page);
      if(errorNumber===16&&features.windowFrameFeedback)await assertWindowFrameFailure(page);
      if([17,28].includes(errorNumber)&&features.columnWriteFeedback)await assertColumnWriteFailure(page);
      if([21,30].includes(errorNumber)&&features.groupDeleteFeedback)await assertGroupDeleteFailure(page,{sidebarVisible:errorNumber!==30});
      if(errorNumber===8){
        if(features.organizationFeedback)await assertOrganizationFailure(page);
        await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeEnabled();
        assert.equal(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'].label),original.entries['web-portal'].label);
      }
      if(errorNumber===9){
        await expect(page.locator('.group-form')).toBeVisible();
        assert.equal(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.groups.includes('Neues Projekt')),false);
        if(features.groupCreateFeedback)await assertGroupCreateFailure(page);
      }
      if(errorNumber===10){
        if(features.scopedGroupNames)await assertGroupNameConflict(page);
        else{await expect(page.locator('#action-feedback details')).toHaveCount(0);await expect(page.locator('#action-feedback .retry')).toHaveCount(0);}
      }
      if(errorNumber===13){
        if(features.missingSandboxFeedback)await assertMissingSandbox(page);
        else await expect(page.locator('#action-feedback .feedback-message')).toContainText('Aktualisiere die Liste');
      }
      if(errorNumber===18){
        if(features.independentThemeRetries)await assertCombinedFailures(page);
        else await expect(notices).toHaveCount(3);
      }
      if(errorNumber===29&&features.stableErrorOrder)await assertCombinedFailures(page,{remaining:['theme','inventory','columns','window']});
      if([1,22].includes(errorNumber)&&features.hideUnavailableSbx)await assertSbxUnavailable(page);
      if([4,5].includes(errorNumber)&&features.hideUnavailableDocker)await assertDockerUnavailable(page);
      if([2,23].includes(errorNumber)&&features.suspendInventoryOnTimeout)await assertInventoryTimeout(page,{hasSnapshot:errorNumber===23});
      if([3,24].includes(errorNumber)&&features.suspendInventoryOnInvalidResponse)await assertInvalidInventoryResponse(page,{hasSnapshot:errorNumber===24});
      if([7,20,26].includes(errorNumber)&&features.blockUnreadablePreferences)await assertPreferencesUnreadable(page,{hasSnapshot:errorNumber===26});
      if(errorNumber===19&&features.initialThemeError){
        await assertThemeWriteFailure(page);
        await expect(status).toHaveText('Darstellung nicht gespeichert');
        await expect(page.locator('#theme-feedback')).toBeVisible();
        await expect(page.locator('#preferences-feedback')).toHaveCount(0);
        await expect(page.locator('.editor')).toBeVisible();
        await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeEnabled();
      }
      if(errorNumber===20)await expect(notices).toHaveCount(2);
      if(errorNumber===21)await expect(page.locator('.sidebar .nav').filter({hasText:'Web'})).toBeVisible();
      for(const details of await notices.locator('details').all())await expect(details).not.toHaveAttribute('open');
      await expect(page.locator('footer button')).toHaveCount(0);
    }else{
      assert.ok(await page.locator('[role="alert"],.alert').count()>0||/Fehler:/.test(await status.innerText()),'Expected error state is missing');
    }
  }
  await assertHealthyPage(page,{features,theme,runtimeErrors});
}
