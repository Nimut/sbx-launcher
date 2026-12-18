import {test,expect} from '@playwright/test';
import appConfig from '../../../app-config.json' with {type:'json'};
import {cases} from './scenarios.mjs';
import {fixtureData,groupIds} from './fixtures.mjs';
import {openApp,setFailures} from './support.mjs';
import {assertHealthyPage,assertDataSuspended,assertSbxUnavailable,assertDockerUnavailable,assertInventoryTimeout,assertInvalidInventoryResponse,assertPreferencesUnreadable,assertOrganizationFailure,assertGroupCreateFailure,assertGroupDeleteFailure,assertGroupNameConflict,assertTerminalFailure,assertShellFailure,assertMissingSandbox,assertClipboardFailure,assertThemeWriteFailure,assertWindowFrameFailure,assertColumnWriteFailure,assertCombinedFailures,verifyScenario} from './assertions.mjs';

const scenarioById=id=>cases.find(scenario=>scenario.id===id);
const footer=page=>page.locator('footer [role="status"]');
const isOrganizationChange=({command})=>['update_sandbox_entry','create_group','delete_group'].includes(command);
const writesOrganization=request=>isOrganizationChange(request)||request.command==='recreate_preferences';
const writesPreferences=request=>writesOrganization(request)||request.command==='save_view_preferences';
const confirmGroupDeletion=async(page,path)=>{
  await page.getByRole('button',{name:`Gruppe ${path} löschen`,exact:true}).click();
  await page.locator('.group-delete[data-confirm-delete]').click();
};
const apiCallCounts=page=>page.evaluate(()=>Object.fromEntries(
  ['inventory','save_view_preferences','plugin:window|set_theme'].map(command=>[
    command,window.__SBX_SCREENSHOTS__.calls.filter(call=>call===command).length,
  ]),
));
const storedGroupIds=(settings,name,parent='')=>settings.groups.filter(id=>{
  const label=settings.groupNames[id];
  const parentId=settings.groupParents?.[id]??'';
  return label===name&&parentId===parent;
});

test('SBX-Fehlercode bestimmt das Sperren geladener Daten unabhängig vom technischen Meldungstext',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  const note=page.getByRole('textbox',{name:'Notizen',exact:true});
  const draft='Noch nicht gespeicherte Notiz';
  await note.fill(draft);
  await setFailures(page,{inventory:'codeOverridesMessage'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertInventoryTimeout(page,{hasSnapshot:true,variant:'codeOverridesMessage'});
  await expect(note).toHaveValue(draft);
  await setFailures(page,{inventory:null});
  await page.locator('#inventory-feedback .retry').click();
  await expect(page.locator('#inventory-feedback')).toHaveCount(0);
  await expect(page.locator('.list')).toHaveJSProperty('inert',false);
  await expect(note).toHaveValue(draft);
  await expect(note).toBeEditable();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('SBX-Fehlercode ohne technische Details sperrt geladene Daten bis zur erfolgreichen Prüfung',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  const before=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  await setFailures(page,{inventory:'missingWithoutDetails'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  const feedback=page.locator('#inventory-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('.feedback-message')).toContainText('SBX installiert und über den PATH erreichbar');
  await expect(feedback.locator('details')).toHaveCount(0);
  await assertDataSuspended(page);
  await expect(page.locator('.sandbox.selected')).toBeVisible();
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await setFailures(page,{inventory:null});
  await feedback.locator('.retry').click();
  await expect(feedback).toHaveCount(0);
  await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
  await expect(page.locator('.detail-top')).toBeVisible();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings)).toEqual(before);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const scenario of cases){
  test(`${scenario.id}: ${scenario.title}`,async({page,baseURL},testInfo)=>{
    const theme=testInfo.project.name;
    const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario});
    if(scenario.run)await scenario.run(page);
    await verifyScenario(page,{scenario,theme,runtimeErrors});
  });
}

test('Die Auswahl bleibt beim Einklappen erhalten und folgt bei Filterwechsel der sichtbaren Reihenfolge',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const web=page.getByRole('button',{name:'Web',exact:true});
  const backend=page.locator('.section-title').filter({hasText:'Backend'});
  const selected=page.locator('.sandbox.selected');
  const search=page.getByRole('textbox',{name:'Sandboxes suchen'});
  await web.click();
  await expect(selected).toHaveAttribute('data-sandbox-name','api-service');
  await backend.click();
  await expect(selected).toHaveCount(0);
  await expect(page.locator('.detail-name p')).toHaveText('api-service');

  await page.getByRole('button',{name:'Favoriten'}).click();
  await expect(selected).toHaveAttribute('data-sandbox-name','launcher-dev');
  await web.click();
  await expect(selected).toHaveAttribute('data-sandbox-name','web-portal');
  await search.fill('api-service');
  await expect(selected).toHaveAttribute('data-sandbox-name','api-service');
  await search.clear();
  await expect(backend).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('.detail-name p')).toHaveText('api-service');
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Ziehen einer Sandbox in eine Untergruppe aktualisiert Liste und Details und speichert genau einmal',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const sandbox=page.locator('.sandbox[data-sandbox-name="web-portal"]');
  await sandbox.click();
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.saving=true;});
  await sandbox.dragTo(page.getByRole('button',{name:'Web › Backend',exact:true}));
  await expect(footer(page)).toHaveText('Sandbox wird verschoben …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishSaving());

  const backend=page.locator('.group-section').filter({has:page.locator(':scope > .section-title').filter({hasText:'Backend'})});
  await expect(backend.locator('.sandbox.selected')).toHaveAttribute('data-sandbox-name','web-portal');
  await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue(groupIds.Backend);
  const writes=(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests)).filter(isOrganizationChange);
  expect(writes).toEqual([{command:'update_sandbox_entry',args:{name:'web-portal',changes:{group:groupIds.Backend}}}]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Verschieben nach „Ohne Gruppe“ übernimmt auch neuere Werte aus der Backend-Antwort',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const sandbox=page.locator('.sandbox[data-sandbox-name="web-portal"]');
  await sandbox.click();
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.settings.entries['web-portal'].note='Neuere Notiz';});
  await sandbox.dragTo(page.locator('#sidebar').getByRole('button',{name:/^Ohne Gruppe/}));
  await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue('');
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue('Neuere Notiz');
  const updates=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='update_sandbox_entry'));
  expect(updates.map(request=>request.args)).toEqual([{name:'web-portal',changes:{group:''}}]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Wiederholen eines fehlgeschlagenen Verschiebens erhält zwischenzeitlich gespeicherte Notizen',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const stored=()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries);
  const sandbox=page.locator('.sandbox[data-sandbox-name="web-portal"]');
  await setFailures(page,{save:true});
  await sandbox.dragTo(page.getByRole('button',{name:'Web › Backend',exact:true}));
  const retry=page.locator('#move-feedback .retry');
  await expect(retry).toBeVisible();
  expect((await stored())['web-portal'].group).toBe(groupIds.Web);

  await setFailures(page,{save:false});
  await page.locator('.sandbox[data-sandbox-name="launcher-dev"]').click();
  const note='Neue Notiz nach dem fehlgeschlagenen Verschieben';
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(note);
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect.poll(async()=>(await stored())['launcher-dev'].note).toBe(note);
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  const before=await stored();
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect.poll(stored).toEqual({...before,'web-portal':{...before['web-portal'],group:groupIds.Backend}});
  const moves=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='update_sandbox_entry'&&request.args.name==='web-portal'));
  const move={name:'web-portal',changes:{group:groupIds.Backend}};
  expect(moves.map(request=>request.args)).toEqual([move,move]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const changedGroup of [false,true]){
  test(`Verschieben mit ungespeicherten Eingaben ${changedGroup?'behält die im Entwurf gewählte Gruppe':'übernimmt die Zielgruppe im Entwurf'}`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    const sandbox=page.locator('.sandbox[data-sandbox-name="web-portal"]');
    const saved=fixtureData.responses.load_preferences.entries['web-portal'];
    const draft={...fixtureData.variants.organizationEdit,group:changedGroup?groupIds.Desktop:saved.group};
    const expected={...draft,group:changedGroup?groupIds.Desktop:groupIds.Backend};
    const stored=()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal']);
    await sandbox.click();
    await fillOrganization(page,draft);
    await sandbox.dragTo(page.getByRole('button',{name:'Web › Backend',exact:true}));
    await expect.poll(stored).toEqual({...saved,group:groupIds.Backend});
    await expectOrganization(page,expected);

    await page.locator('.sandbox[data-sandbox-name="launcher-dev"]').click();
    await sandbox.click();
    await expectOrganization(page,expected);
    await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
    const updates=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='update_sandbox_entry'));
    const {group,...otherChanges}=expected;
    expect(updates.map(request=>request.args.changes)).toEqual([{group:groupIds.Backend},changedGroup?expected:otherChanges]);
    await expect.poll(stored).toEqual(expected);
    await expect(page.getByText('Ungespeicherte Änderungen',{exact:true})).toHaveCount(0);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Manuelle Aktionen haben Vorrang vor der automatischen Aktualisierung',async({page,baseURL},testInfo)=>{
  await page.clock.install();
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.evaluate(()=>{Object.assign(window.__SBX_SCREENSHOTS__,{loading:true,launching:{start:true}});});
  await page.clock.fastForward(appConfig.sbx.refreshIntervalMs);
  await expect(footer(page)).toHaveText('Sandboxes werden aktualisiert …');
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  await expect(footer(page)).toHaveText('Terminal wird geöffnet …');

  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(footer(page)).toHaveText('Sandboxes werden aktualisiert …');
  expect((await apiCallCounts(page)).inventory).toBe(2);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await expect(footer(page)).toHaveText('Terminal wird geöffnet …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
  await expect(footer(page)).toHaveText('Terminalstart angefordert.');
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Die Statuszeile zeigt während einer manuellen Aktion deren Fortschritt und danach den neuesten aktiven Fehler',async({page,baseURL},testInfo)=>{
  await page.clock.install();
  const scenario=scenarioById('error-09-save-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
  await page.clock.fastForward(appConfig.sbx.refreshIntervalMs);
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishLoading==='function');
  await expect(footer(page)).toHaveText('Gruppe nicht gespeichert');
  for(const fails of [false,true]){
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching.start=true;});
    await setFailures(page,{launch:fails});
    await page.getByRole('button',{name:'Öffnen',exact:true}).click();
    await expect(footer(page)).toHaveText('Terminal wird geöffnet …');
    await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
    await expect(page.locator('#group-create-feedback')).toBeVisible();
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
    await expect(footer(page)).toHaveText(fails?'Terminalstart fehlgeschlagen':'Gruppe nicht gespeichert');
    await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  }
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await setFailures(page,{launch:false});
  await page.locator('#launch-feedback .retry').click();
  await expect(footer(page)).toHaveText('Gruppe nicht gespeichert');
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const first of ['start','shell']){
  const second=first==='start'?'shell':'start';
  const labels={start:'Öffnen',shell:'Linux-Shell'};
  test(`Während „${labels[first]}“ läuft, lässt sich „${labels[second]}“ unabhängig starten`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching={start:true,shell:true};});
    const button=kind=>page.getByRole('button',{name:labels[kind],exact:true});
    await button(first).click();
    await expect(button(first)).toBeDisabled();
    await expect(button(second)).toBeEnabled();
    await button(second).click();
    await expect(button(second)).toBeDisabled();
    await expect(button(first)).toBeDisabled();
    await expect(footer(page)).toHaveText('Terminal wird geöffnet …');
    await page.evaluate(kind=>window.__SBX_SCREENSHOTS__.finishLaunch[kind](),second);
    await expect(button(second)).toBeEnabled();
    await expect(button(first)).toBeDisabled();
    await expect(footer(page)).toHaveText(first==='start'?'Terminal wird geöffnet …':'Linux-Shell wird geöffnet …');
    await page.evaluate(kind=>window.__SBX_SCREENSHOTS__.finishLaunch[kind](),first);
    await expect(button(first)).toBeEnabled();
    const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='launch_sandbox').map(r=>r.args));
    expect(launches).toEqual([{name:'web-portal',kind:first},{name:'web-portal',kind:second}]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Terminal- und Shellfehler lassen sich nach parallelen Starts einzeln wiederholen',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching={start:true,shell:true};});
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  await page.getByRole('button',{name:'Linux-Shell',exact:true}).click();
  await setFailures(page,{launch:true});
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.shell());
  await expect(page.locator('#shell-feedback')).toBeVisible();
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
  await expect(footer(page)).toHaveText('Terminalstart fehlgeschlagen');
  await setFailures(page,{launch:false});
  await page.locator('#details #launch-feedback .retry').click();
  await expect(page.locator('#launch-feedback')).toHaveCount(0);
  await assertShellFailure(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await page.locator('.main #shell-feedback .retry').click();
  await expect(page.locator('#shell-feedback')).toHaveCount(0);
  const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='launch_sandbox').map(r=>r.args));
  expect(launches).toEqual(['start','shell','start','shell'].map(kind=>({name:'web-portal',kind})));
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Docker-Fehler bleibt nach Abschluss eines bereits angeforderten Terminalstarts sichtbar und verschwindet nach Wiederholung',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching.start=true;});
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  await expect(footer(page)).toHaveText('Terminal wird geöffnet …');
  await setFailures(page,{inventory:'daemon'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertDockerUnavailable(page,{hasSnapshot:true,activity:'Terminal wird geöffnet …'});
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
  await expect(page.locator('.launch-buttons .primary')).toBeDisabled();
  await expect(footer(page)).toHaveText('Docker nicht erreichbar');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await setFailures(page,{inventory:null});
  await page.locator('#inventory-feedback .retry').click();
  await expect(page.locator('#inventory-feedback')).toHaveCount(0);
  await expect(page.locator('.launch-buttons .primary')).toBeEnabled();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('.sandbox')).toHaveCount(fixtureData.responses.inventory.length);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Terminalfehler bleibt nach erfolgreicher Hintergrundaktualisierung sichtbar und ist wiederholbar',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-11-terminal-start');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertTerminalFailure(page);
  await expect(footer(page)).toHaveText('Terminalstart fehlgeschlagen');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await setFailures(page,{launch:false});
  await page.locator('#launch-feedback .retry').click();
  await expect(page.locator('#launch-feedback')).toHaveCount(0);
  await expect(footer(page)).toHaveText('Terminalstart angefordert.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const trigger of ['Öffnen','Doppelklick']){
  test(`Terminalfehler über den Startbuttons (${trigger}) zeigt Diagnose und wiederholt den Start ohne Datenverlust`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-11-terminal-start');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    const draft='Notiz vor dem Terminalstart, noch nicht gespeichert.';
    await note.fill(draft);
    if(trigger==='Öffnen')await page.getByRole('button',{name:'Öffnen',exact:true}).click();
    else await page.locator('.sandbox.selected').dblclick();
    await assertTerminalFailure(page);
    await expect(page.locator('#launch-feedback details')).not.toHaveAttribute('open');
    await page.locator('#launch-feedback summary').click();
    await expect(page.locator('#launch-feedback pre')).toBeVisible();
    await expect(page.locator('#launch-feedback pre')).toHaveText(fixtureData.errors.launch_sandbox.unavailable.message);
    await page.locator('#launch-feedback .retry').click();
    await assertTerminalFailure(page);
    await expect(note).toHaveValue(draft);
    await setFailures(page,{launch:false});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching.start=true;});
    await page.locator('#launch-feedback .retry').click();
    await expect(page.locator('#launch-feedback')).toHaveCount(0);
    await expect(footer(page)).toHaveText('Terminal wird geöffnet …');
    await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeDisabled();
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
    await expect(footer(page)).toHaveText('Terminalstart angefordert.');
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
    await expect(note).toHaveValue(draft);
    const state=await page.evaluate(()=>({
      launches:window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args),
      requests:window.__SBX_SCREENSHOTS__.requests,
      settings:window.__SBX_SCREENSHOTS__.settings,
    }));
    expect(state.launches).toEqual(Array(3).fill({name:'web-portal',kind:'start'}));
    expect(state.requests.filter(writesOrganization)).toEqual([]);
    const {view:_,...originalSettings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(originalSettings);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Ein erfolgreicher zweiter Doppelklick entfernt den Terminalfehler und zeigt den grünen Status',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-11-terminal-start');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  const sandbox=page.locator('.sandbox').filter({hasText:'web-portal'});
  await sandbox.dblclick();
  await assertTerminalFailure(page);
  await setFailures(page,{launch:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching.start=true;});
  await sandbox.dblclick();
  await expect(page.locator('#launch-feedback')).toHaveCount(0);
  await expect(footer(page)).toHaveText('Terminal wird geöffnet …');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
  await expect(page.locator('#launch-feedback')).toHaveCount(0);
  await expect(footer(page)).toHaveText('Terminalstart angefordert.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
  const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args));
  expect(launches).toEqual(Array(2).fill({name:'web-portal',kind:'start'}));
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Terminalfehler bleibt beim Auswahlwechsel sichtbar und die Wiederholung startet die ursprünglich gewählte Sandbox',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-11-terminal-start');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertTerminalFailure(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await expect(page.locator('.sandbox.selected')).toContainText('launcher-dev');
  await expect(page.locator('.main #launch-feedback')).toBeVisible();
  await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeEnabled();
  await expect(footer(page)).toHaveText('Terminalstart fehlgeschlagen');
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await assertTerminalFailure(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await setFailures(page,{launch:false});
  await page.locator('.main #launch-feedback .retry').click();
  await expect(page.locator('#launch-feedback')).toHaveCount(0);
  await expect(page.locator('.sandbox.selected')).toContainText('launcher-dev');
  await expect(footer(page)).toHaveText('Terminalstart angefordert.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args));
  expect(launches).toEqual(Array(2).fill({name:'web-portal',kind:'start'}));
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const retry of ['Erneut versuchen','Linux-Shell']){
  test(`Shellfehler über den Startbuttons bleibt nach Aktualisierung sichtbar und wird über „${retry}“ behoben`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-12-shell-start');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    const draft='Notiz vor dem Shellstart, noch nicht gespeichert.';
    await note.fill(draft);
    await page.getByRole('button',{name:'Linux-Shell',exact:true}).click();
    await assertShellFailure(page);
    await expect(page.locator('#shell-feedback details')).not.toHaveAttribute('open');
    await page.locator('#shell-feedback summary').click();
    await expect(page.locator('#shell-feedback pre')).toBeVisible();
    await expect(page.locator('#shell-feedback pre')).toHaveText(fixtureData.errors.launch_sandbox.unavailable.message);
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertShellFailure(page);
    await expect(note).toHaveValue(draft);
    const button=retry==='Erneut versuchen'?page.locator('#shell-feedback .retry'):page.getByRole('button',{name:'Linux-Shell',exact:true});
    await button.click();
    await assertShellFailure(page);
    await setFailures(page,{launch:false});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.launching.shell=true;});
    await button.click();
    await expect(page.locator('#shell-feedback')).toHaveCount(0);
    await expect(footer(page)).toHaveText('Linux-Shell wird geöffnet …');
    await expect(page.getByRole('button',{name:'Linux-Shell',exact:true})).toBeDisabled();
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.shell());
    await expect(footer(page)).toHaveText('Shellstart angefordert.');
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
    await expect(page.locator('#shell-feedback')).toHaveCount(0);
    await expect(note).toHaveValue(draft);
    const state=await page.evaluate(()=>({
      launches:window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args),
      requests:window.__SBX_SCREENSHOTS__.requests,
      settings:window.__SBX_SCREENSHOTS__.settings,
    }));
    expect(state.launches).toEqual(Array(3).fill({name:'web-portal',kind:'shell'}));
    expect(state.requests.filter(writesOrganization)).toEqual([]);
    const {view:_,...originalSettings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(originalSettings);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Shellfehler bleibt beim Auswahlwechsel sichtbar und die Wiederholung öffnet die Shell der ursprünglichen Sandbox',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-12-shell-start');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertShellFailure(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await expect(page.locator('.sandbox.selected')).toContainText('launcher-dev');
  await expect(page.locator('.main #shell-feedback')).toBeVisible();
  await expect(footer(page)).toHaveText('Shellstart fehlgeschlagen');
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await assertShellFailure(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await setFailures(page,{launch:false});
  await page.locator('.main #shell-feedback .retry').click();
  await expect(page.locator('#shell-feedback')).toHaveCount(0);
  await expect(page.locator('.sandbox.selected')).toContainText('launcher-dev');
  await expect(footer(page)).toHaveText('Shellstart angefordert.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args));
  expect(launches).toEqual(Array(2).fill({name:'web-portal',kind:'shell'}));
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const trigger of ['Öffnen','Linux-Shell']){
  test(`Entfernte Sandbox (${trigger}) sperrt ihre Startaktionen bis zur erfolgreichen Aktualisierung und erhält gespeicherte Daten`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-13-sandbox-removed');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    const draft='Notiz vor dem Startversuch, noch nicht gespeichert.';
    await note.fill(draft);
    await page.getByRole('button',{name:trigger,exact:true}).click();
    await assertMissingSandbox(page);
    const feedback=page.locator('#sandbox-missing-feedback-web-portal');
    await expect(feedback.locator('details')).not.toHaveAttribute('open');
    await feedback.locator('summary').click();
    await expect(feedback.locator('pre')).toBeVisible();
    await page.locator('.sandbox.selected').dblclick();
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args)))
      .toEqual([{name:'web-portal',kind:trigger==='Öffnen'?'start':'shell'}]);
    await setFailures(page,{inventory:'timeout'});
    await feedback.locator('.retry').click();
    await expect(page.locator('#inventory-feedback .feedback-title')).toHaveText('Zeitlimit überschritten');
    await expect(footer(page)).toHaveText('Zeitlimit überschritten');
    for(const selector of ['#sidebar','.list','#details'])await expect(page.locator(selector)).toHaveJSProperty('inert',true);
    await expect(page.locator('#inventory-feedback .retry')).toBeEnabled();
    await expect(feedback).toBeVisible();
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
    await page.evaluate(()=>{
      const state=window.__SBX_SCREENSHOTS__;
      state.inventory=state.inventory.filter(sandbox=>sandbox.name!=='web-portal');
      state.failures.inventory=null;state.failures.launch=false;
    });
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('[id^="sandbox-missing-feedback-"],#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('.sandbox').filter({hasText:'web-portal'})).toHaveCount(0);
    await expect(page.locator('.sandbox.selected')).toHaveAttribute('data-sandbox-name','rust-lab');
    await expect(page.locator('.sandbox').first()).toHaveClass(/selected/);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,
      requests:window.__SBX_SCREENSHOTS__.requests}));
    const {view:_,...originalSettings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(originalSettings);expect(state.requests.filter(writesOrganization)).toEqual([]);
    await page.evaluate(sandbox=>{
      const state=window.__SBX_SCREENSHOTS__;
      state.inventory=[...state.inventory,sandbox];
    },fixtureData.responses.inventory.find(sandbox=>sandbox.name==='web-portal'));
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    await expect(note).toHaveValue(draft);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Entfernte Sandbox bleibt nach dem erfolgreichen Start einer anderen Sandbox gesperrt und die Aktualisierung wählt den ersten Listeneintrag',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-13-sandbox-removed');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await assertMissingSandbox(page,{inDetails:false});
  await setFailures(page,{launch:false});
  await page.getByRole('button',{name:'Linux-Shell',exact:true}).click();
  await assertMissingSandbox(page,{inDetails:false});
  await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeEnabled();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await assertMissingSandbox(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.inventory=window.__SBX_SCREENSHOTS__.inventory.filter(sandbox=>sandbox.name!=='web-portal');});
  await page.locator('.main #sandbox-missing-feedback-web-portal .retry').click();
  await expect(page.locator('[id^="sandbox-missing-feedback-"]')).toHaveCount(0);
  await expect(page.locator('.sandbox').first()).toHaveClass(/selected/);
  await expect(page.locator('.sandbox.selected')).toHaveAttribute('data-sandbox-name','rust-lab');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args));
  expect(launches).toEqual([{name:'web-portal',kind:'start'},{name:'launcher-dev',kind:'shell'}]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const view of ['group','search','collapsed','empty','returned']){
  test(`Entfernte Sandbox: Aktualisierung wählt den ersten sichtbaren Listeneintrag (${view})`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-13-sandbox-removed');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    if(view==='group')await page.getByRole('button',{name:'Web',exact:true}).click();
    if(view==='search')await page.getByRole('textbox',{name:'Sandboxes suchen'}).fill('codex');
    if(view==='collapsed')await page.locator('.section-title').filter({hasText:'Ohne Gruppe'}).click();
    await scenario.run(page);
    await assertMissingSandbox(page);
    await page.evaluate(view=>{
      const state=window.__SBX_SCREENSHOTS__;
      if(view==='empty')state.inventory=[];
      else if(view!=='returned')state.inventory=state.inventory.filter(sandbox=>sandbox.name!=='web-portal');
      state.failures.launch=false;
    },view);
    await page.locator('#sandbox-missing-feedback-web-portal .retry').click();
    await expect(page.locator('[id^="sandbox-missing-feedback-"]')).toHaveCount(0);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    if(view==='empty'){
      await expect(page.locator('.sandbox.selected')).toHaveCount(0);
      await expect(page.locator('.details .detail-top')).toHaveCount(0);
      await expect(page.locator('.details .empty')).toContainText('Sandbox auswählen');
    }else{
      await expect(page.locator('.sandbox').first()).toHaveClass(/selected/);
      const expected=view==='group'?'api-service':view==='collapsed'?'launcher-dev':'rust-lab';
      await expect(page.locator('.sandbox.selected')).toHaveAttribute('data-sandbox-name',expected);
    }
    if(view==='group')await expect(page.locator('.main h1')).toHaveText('Web');
    if(view==='search')await expect(page.getByRole('textbox',{name:'Sandboxes suchen'})).toHaveValue('codex');
    if(view==='collapsed')await expect(page.locator('.section-title').filter({hasText:'Ohne Gruppe'})).toHaveAttribute('aria-expanded','false');
    if(view==='returned'){
      await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
      await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeEnabled();
      await page.getByRole('button',{name:'Öffnen',exact:true}).click();
      await expect(footer(page)).toHaveText('Terminalstart angefordert.');
    }
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Entfernte Sandbox bleibt nach einer bereits vor dem Startfehler begonnenen Aktualisierung gesperrt',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-13-sandbox-removed');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(footer(page)).toHaveText('Sandboxes werden aktualisiert …');
  await scenario.run(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await assertMissingSandbox(page);
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.inventory=window.__SBX_SCREENSHOTS__.inventory.filter(sandbox=>sandbox.name!=='web-portal');});
  await page.locator('#sandbox-missing-feedback-web-portal .retry').click();
  await expect(page.locator('[id^="sandbox-missing-feedback-"]')).toHaveCount(0);
  await expect(page.locator('.sandbox').first()).toHaveClass(/selected/);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const first of ['Start','Kopieren']){
  test(`Start- und Kopierfehler bleiben unabhängig, wenn zuerst ${first} gelingt`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-11-terminal-start');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await scenario.run(page);
    const launch=page.locator('#launch-feedback');
    const copy=page.getByRole('button',{name:'Shell-Befehl kopieren',exact:true});
    await setFailures(page,{clipboard:true});
    await copy.click();
    await assertClipboardFailure(page,{kind:'shell'});
    await expect(launch.locator('.retry')).toBeEnabled();
    await expect(footer(page)).toHaveText('Kopieren fehlgeschlagen');
    await setFailures(page,{clipboard:false,launch:false});
    if(first==='Start'){
      await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
      await assertClipboardFailure(page,{kind:'shell',inDetails:false});
      await page.locator('.main #launch-feedback .retry').click();
      await expect(launch).toHaveCount(0);
      await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
      await assertClipboardFailure(page,{kind:'shell'});
      await copy.click();
    }else{
      await copy.click();
      await expect(page.locator('#clipboard-feedback')).toHaveCount(0);
      await assertTerminalFailure(page);
      await launch.locator('.retry').click();
    }
    await expect(page.locator('#launch-feedback,#clipboard-feedback')).toHaveCount(0);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='launch_sandbox').map(r=>r.args));
    expect(launches).toEqual(Array(2).fill({name:'web-portal',kind:'start'}));
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

for(const kind of ['start','shell']){
  const field=kind==='shell'?'Shell-Befehl':'Startbefehl';
  const expectedCommand=kind==='shell'?'sbx exec -it web-portal bash':'sbx run --name web-portal';
  test(`Kopierfehler (${field}) bleibt kompakt über den Befehlen, markiert den Befehl und verschwindet nach erfolgreichem Kopieren`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-14-clipboard');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const draft='Notiz vor dem Kopieren, noch nicht gespeichert.';
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    await note.fill(draft);
    const button=page.getByRole('button',{name:`${field} kopieren`,exact:true});
    await button.click();
    await assertClipboardFailure(page,{kind});
    const feedback=page.locator('#clipboard-feedback');
    await expect(feedback.locator('details')).not.toHaveAttribute('open');
    await feedback.locator('summary').click();
    await expect(feedback.locator('pre')).toBeVisible();
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertClipboardFailure(page,{kind,focused:false});
    await button.click();
    await assertClipboardFailure(page,{kind});
    await setFailures(page,{clipboard:false});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.copying=true;});
    await button.click();
    await expect(feedback).toHaveCount(0);
    await expect(footer(page)).toHaveText(`${field} wird kopiert …`);
    await expect(button).toBeDisabled();
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishCopying());
    await expect(footer(page)).toHaveText('Kopiert.');
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
    await expect(feedback).toHaveCount(0);
    await expect(page.getByRole('textbox',{name:field,exact:true})).not.toHaveAttribute('aria-describedby');
    await expect(note).toHaveValue(draft);
    const state=await page.evaluate(()=>({
      copies:window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='plugin:clipboard-manager|write_text').map(request=>request.args.text),
      requests:window.__SBX_SCREENSHOTS__.requests,
    }));
    expect(state.copies).toEqual(Array(3).fill(expectedCommand));
    expect(state.requests.filter(writesOrganization)).toEqual([]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });

  test(`Kopierfehler (${field}) behält seinen Bezug bei Auswahlwechsel und der erneute Klick kopiert den angezeigten Befehl`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-14-clipboard');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    await page.getByRole('button',{name:`${field} kopieren`,exact:true}).click();
    await assertClipboardFailure(page,{kind});
    await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
    await assertClipboardFailure(page,{kind,inDetails:false});
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    await assertClipboardFailure(page,{kind});
    await setFailures(page,{clipboard:false});
    await page.getByRole('button',{name:`${field} kopieren`,exact:true}).click();
    await expect(page.locator('#clipboard-feedback')).toHaveCount(0);
    await expect(footer(page)).toHaveText('Kopiert.');
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
    await page.getByRole('button',{name:`${field} kopieren`,exact:true}).click();
    const copies=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='plugin:clipboard-manager|write_text').map(request=>request.args.text));
    const currentCommand=kind==='shell'?'sbx exec -it launcher-dev bash':'sbx run --name launcher-dev';
    expect(copies).toEqual([expectedCommand,expectedCommand,currentCommand]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Schreibfehler der Darstellung erscheint über der Liste, erhält Daten und Eingaben und verschwindet erst nach erfolgreichem Speichern',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.getByRole('button',{name:'Web',exact:true}).click();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  const draft='Notiz vor dem Themewechsel, noch nicht gespeichert.';
  const note=page.getByRole('textbox',{name:'Notizen',exact:true});
  await note.fill(draft);
  await setFailures(page,{viewSave:true});
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  const theme=testInfo.project.name==='dark'?'light':'dark';
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await assertThemeWriteFailure(page);
  const feedback=page.locator('#theme-feedback');
  await expect(feedback.locator('details')).not.toHaveAttribute('open');
  await feedback.locator('summary').click();
  await expect(feedback.locator('pre')).toBeVisible();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.theme)).toBe(testInfo.project.name);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertThemeWriteFailure(page);
  await expect(page.locator('.main h1')).toHaveText('Web');
  await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
  await expect(note).toHaveValue(draft);
  await setFailures(page,{viewSave:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.viewSaving=true;});
  await feedback.locator('.retry').click();
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishViewSaving==='function');
  await assertThemeWriteFailure(page,{activity:'Darstellung wird gespeichert …'});
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishViewSaving());
  await expect(feedback).toHaveCount(0);
  await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(note).toHaveValue(draft);
  const state=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,settings:window.__SBX_SCREENSHOTS__.settings,
    requests:window.__SBX_SCREENSHOTS__.requests}));
  const {view,...settings}=fixtureData.responses.load_preferences;
  expect(state.view).toEqual({...view,theme});
  expect(state.settings).toEqual(settings);
  expect(state.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args)).toEqual([
    {view:{theme}},{view:{theme}},
  ]);
  expect(state.requests.filter(writesOrganization)).toEqual([]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Wiederholung des Theme-Speicherfehlers speichert nach weiteren Wechseln die aktuell aktive Darstellung',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const toggle=page.getByRole('button',{name:'Dunkle Ansicht',exact:true});
  await setFailures(page,{viewSave:true});
  await toggle.click();
  await assertThemeWriteFailure(page);
  await toggle.click();
  await assertThemeWriteFailure(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme',testInfo.project.name);
  await setFailures(page,{viewSave:false});
  await page.locator('#theme-feedback .retry').click();
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const state=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,
    requests:window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args)}));
  const first=testInfo.project.name==='dark'?'light':'dark';
  expect(state.view.theme).toBe(testInfo.project.name);
  expect(state.requests).toEqual([{view:{theme:first}},{view:{theme:testInfo.project.name}},{view:{theme:testInfo.project.name}}]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Erfolgreiches Speichern der Darstellung entfernt einen unabhängigen Fehler des Fensterrahmens nicht',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{failures:{windowTheme:true}}}});
  await expect(page.locator('#window-feedback')).toBeVisible();
  await setFailures(page,{viewSave:true});
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  await assertThemeWriteFailure(page);
  await setFailures(page,{viewSave:false});
  await page.locator('#theme-feedback .retry').click();
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await expect(page.locator('#window-feedback')).toBeVisible();
  await expect(footer(page)).toHaveText('Fensterrahmen nicht angepasst');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await assertHealthyPage(page,{theme:testInfo.project.name==='dark'?'light':'dark',runtimeErrors});
});

test('Fensterrahmenfehler über der Liste erhält Daten und Eingaben und verschwindet nach erfolgreicher Wiederholung',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-16-window-theme');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await assertWindowFrameFailure(page);
  await page.getByRole('button',{name:'Web',exact:true}).click();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  const draft='Notiz trotz abweichendem Fensterrahmen, noch nicht gespeichert.';
  const note=page.getByRole('textbox',{name:'Notizen',exact:true});
  await note.fill(draft);
  const feedback=page.locator('#window-feedback');
  await expect(feedback.locator('details')).not.toHaveAttribute('open');
  await feedback.locator('summary').click();
  await expect(feedback.locator('pre')).toBeVisible();
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertWindowFrameFailure(page);
  await feedback.locator('.retry').click();
  await assertWindowFrameFailure(page);
  await setFailures(page,{windowTheme:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.windowApplying=true;});
  await feedback.locator('.retry').click();
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishWindowApplying==='function');
  await assertWindowFrameFailure(page,{activity:'Fensterrahmen wird angepasst …'});
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishWindowApplying());
  await expect(feedback).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
  await expect(page.locator('.main h1')).toHaveText('Web');
  await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
  await expect(note).toHaveValue(draft);
  const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  const {view:_,...settings}=fixtureData.responses.load_preferences;
  expect(state.settings).toEqual(settings);
  expect(state.requests.filter(request=>request.command==='plugin:window|set_theme').map(request=>request.args.value))
    .toEqual(Array(3).fill(testInfo.project.name));
  expect(state.requests.filter(writesPreferences)).toEqual([]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Wiederholung des Fensterrahmenfehlers verwendet nach einem Themewechsel die aktuell aktive Darstellung',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-16-window-theme');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await assertWindowFrameFailure(page);
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  const theme=testInfo.project.name==='dark'?'light':'dark';
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await assertWindowFrameFailure(page);
  await setFailures(page,{windowTheme:false});
  await page.locator('#window-feedback .retry').click();
  await expect(page.locator('#window-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const state=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(state.view.theme).toBe(theme);
  expect(state.requests.filter(request=>request.command==='plugin:window|set_theme').map(request=>request.args.value))
    .toEqual([testInfo.project.name,theme,theme]);
  expect(state.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args))
    .toEqual([{view:{theme}}]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Erfolgreiche Anpassung des Fensterrahmens entfernt einen unabhängigen Schreibfehler der Darstellung nicht',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-16-window-theme');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await assertWindowFrameFailure(page);
  await setFailures(page,{viewSave:true});
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  await assertWindowFrameFailure(page,{status:'Darstellung nicht gespeichert'});
  await assertThemeWriteFailure(page);
  await setFailures(page,{windowTheme:false});
  await page.locator('#window-feedback .retry').click();
  await expect(page.locator('#window-feedback')).toHaveCount(0);
  await expect(page.locator('#theme-feedback')).toBeVisible();
  await expect(footer(page)).toHaveText('Darstellung nicht gespeichert');
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await assertHealthyPage(page,{theme:testInfo.project.name==='dark'?'light':'dark',runtimeErrors});
});

const columnWrites=page=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests
  .filter(request=>request.command==='save_view_preferences').map(request=>request.args.view.columns));

test('Beim Einklappen bleibt der Schalter mittig im 42-Pixel-Streifen und die gewählte Breite erhalten',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme});
  const panel=page.getByRole('complementary',{name:'Sandboxes'});
  const toggle=panel.getByRole('button',{name:'Seitenleiste umschalten'});
  const title=panel.getByRole('heading',{name:'Sandboxes',exact:true});
  const resize=page.getByRole('separator',{name:'Breite der Seitenleiste'});
  await resize.press('Shift+ArrowRight');
  const width=fixtureData.responses.load_preferences.view.columns.sidebar+40;
  await expect(panel).toHaveCSS('width',width+'px');
  await expect(title).toBeVisible();
  const button=await toggle.boundingBox();
  const heading=await title.boundingBox();
  expect(button.x).toBeGreaterThan(heading.x+heading.width);
  const rightGap=width-button.x-button.width;
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(title).toBeHidden();
  await expect(resize).toBeHidden();
  await expect(panel).toHaveCSS('width','42px');
  const collapsed=await toggle.boundingBox();
  expect(collapsed.x+collapsed.width/2).toBe(21);
  expect(42-collapsed.x-collapsed.width).toBe(rightGap);
  expect(collapsed.y).toBe(button.y);
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(title).toBeVisible();
  await expect(panel).toHaveCSS('width',width+'px');
  expect(await toggle.boundingBox()).toEqual(button);
  expect(await columnWrites(page)).toEqual([{sidebar:width}]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Gruppenaktionen sind am rechten Rand des Seitenleistenschalters ausgerichtet',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme});
  const panel=page.getByRole('complementary',{name:'Sandboxes'});
  // Lucide icons have different amounts of whitespace inside their SVG bounds.
  const iconRight=button=>button.locator('svg > *').evaluateAll(shapes=>
    Math.max(...shapes.map(shape=>shape.getBoundingClientRect().right)));
  const toggle=panel.getByRole('button',{name:'Seitenleiste umschalten'});
  const add=panel.getByRole('button',{name:'Neue Gruppe'});
  await panel.getByRole('button',{name:'Gruppen bearbeiten'}).click();
  for(const width of [1180,800]){
    await page.setViewportSize({width,height:width===800?520:780});
    await add.click();
    await panel.getByRole('textbox',{name:'Gruppenname'}).press('Escape');
    const right=await iconRight(toggle);
    expect(await iconRight(add)).toBe(right);
    for(const remove of await panel.locator('.group-delete').all())expect(Math.abs(await iconRight(remove)-right)).toBeLessThan(1);
  }
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Im schmalen Fenster bleibt die bevorzugte Detailbreite beim Ändern der Seitenleiste erhalten',async({page,baseURL},testInfo)=>{
  const wide={width:1180,height:780};
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{viewport:wide}});
  const sidebar=page.getByRole('separator',{name:'Breite der Seitenleiste'});
  const details=page.getByRole('separator',{name:'Breite der Detailansicht'});
  const preferred=fixtureData.responses.load_preferences.view.columns.details+120;
  for(let i=0;i<3;i++)await details.press('Shift+ArrowLeft');
  await expect(details).toHaveAttribute('aria-valuenow',String(preferred));
  await page.setViewportSize({...wide,width:900});
  await expect.poll(async()=>Number(await details.getAttribute('aria-valuenow'))).toBeLessThan(preferred);
  const target=Number(await sidebar.getAttribute('aria-valuenow'))-10;
  await sidebar.press('ArrowLeft');
  await expect(sidebar).toHaveAttribute('aria-valuenow',String(target));
  expect((await columnWrites(page)).at(-1)).toEqual({sidebar:target});
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.columns.details)).toBe(preferred);
  await page.setViewportSize(wide);
  await expect(details).toHaveAttribute('aria-valuenow',String(preferred));
  await expect(sidebar).toHaveAttribute('aria-valuenow',String(target));
  await sidebar.dblclick();
  await expect(sidebar).toHaveAttribute('aria-valuenow',String(appConfig.layout.defaultSizes.sidebar));
  expect((await columnWrites(page)).at(-1)).toEqual({sidebar:appConfig.layout.defaultSizes.sidebar});
  await expect(details).toHaveAttribute('aria-valuenow',String(preferred));
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Überlappende Größenänderungen speichern nur das jeweils veränderte Maß',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{viewSaving:true}}});
  const initial=fixtureData.responses.load_preferences.view.columns;
  const sidebar=initial.sidebar+10,details=initial.details+10;
  await page.locator('.sidebar-resizer').press('ArrowRight');
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishViewSaving==='function');
  await page.locator('.details-resizer').press('ArrowLeft');
  expect(await columnWrites(page)).toEqual([{sidebar}]);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishViewSaving());
  await expect.poll(()=>columnWrites(page)).toEqual([{sidebar},{details}]);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.columns)).toEqual({...initial,sidebar,details});
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Nach einem Größenfehler wiederholt die App nur das noch ausstehende Maß',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const initial=fixtureData.responses.load_preferences.view.columns;
  const sidebar=initial.sidebar+10,details=initial.details+10;
  await setFailures(page,{viewSave:true});
  await page.locator('.sidebar-resizer').press('ArrowRight');
  await assertColumnWriteFailure(page);
  await setFailures(page,{viewSave:false});
  await page.locator('.details-resizer').press('ArrowLeft');
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.columns)).toEqual({...initial,details});
  await page.locator('#columns-feedback .retry').click();
  await expect(page.locator('#columns-feedback')).toHaveCount(0);
  expect(await columnWrites(page)).toEqual([{sidebar},{details},{sidebar}]);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.columns)).toEqual({...initial,sidebar,details});
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const axis of [
  {key:'sidebar',handle:'Breite der Seitenleiste',arrow:'ArrowRight'},
  {key:'details',handle:'Breite der Detailansicht',arrow:'ArrowLeft'},
  {key:'detailsHeight',handle:'Höhe der Detailansicht',arrow:'ArrowUp'},
]){
  test(`Größenspeicherfehler (${axis.handle}) erhält die gewählten Größen und wiederholt den aktuellen Stand`,async({page,baseURL},testInfo)=>{
    const scenario=axis.key==='detailsHeight'?{viewport:{width:800,height:1100},options:{longNames:true}}:{};
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    if(axis.key==='detailsHeight')await expect(page.locator('.app')).toHaveClass(/details-below/);
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const initial=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,columns:window.__SBX_SCREENSHOTS__.view.columns}));
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    const draft='Notiz vor der Größenänderung, noch nicht gespeichert.';
    await note.fill(draft);
    const handle=page.getByRole('separator',{name:axis.handle,exact:true});
    const before=Number(await handle.getAttribute('aria-valuenow'));
    await setFailures(page,{viewSave:true});
    await handle.focus();await page.keyboard.press(axis.arrow);
    await assertColumnWriteFailure(page);
    await expect(handle).toHaveAttribute('aria-valuenow',String(before+10));
    const feedback=page.locator('#columns-feedback');
    await expect(feedback.locator('details')).not.toHaveAttribute('open');
    await feedback.locator('summary').click();
    await expect(feedback.locator('pre')).toBeVisible();
    await handle.focus();await page.keyboard.press(axis.arrow);
    await page.waitForFunction(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='save_view_preferences').length===2);
    await assertColumnWriteFailure(page);
    await expect(handle).toHaveAttribute('aria-valuenow',String(before+20));
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertColumnWriteFailure(page);
    await expect(note).toHaveValue(draft);
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.columns)).toEqual(initial.columns);
    await setFailures(page,{viewSave:false});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.viewSaving=true;});
    await feedback.locator('.retry').click();
    await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishViewSaving==='function');
    await assertColumnWriteFailure(page,{activity:'Spaltengrößen werden gespeichert …'});
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishViewSaving());
    await expect(feedback).toHaveCount(0);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
    await expect(handle).toHaveAttribute('aria-valuenow',String(before+20));
    await expect(note).toHaveValue(draft);
    const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,view:window.__SBX_SCREENSHOTS__.view,
      requests:window.__SBX_SCREENSHOTS__.requests}));
    const first={[axis.key]:before+10},latest={[axis.key]:before+20};
    expect(state.view.columns).toEqual({...initial.columns,...latest});
    expect(state.view.theme).toBe(testInfo.project.name);
    expect(state.settings).toEqual(initial.settings);
    expect(state.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args))
      .toEqual([{view:{columns:first}},{view:{columns:latest}},{view:{columns:latest}}]);
    expect(state.requests.filter(writesOrganization)).toEqual([]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Größenspeicherfehler nach Ziehen mit der Maus übernimmt die Größe nach dem Loslassen und lässt sich erneut speichern',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const handle=page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true});
  const before=Number(await handle.getAttribute('aria-valuenow'));
  const box=await handle.boundingBox();
  expect(box).not.toBeNull();
  await setFailures(page,{viewSave:true});
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+24,box.y+box.height/2,{steps:3});
  await expect(handle).toHaveAttribute('aria-valuenow',String(before+24));
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='save_view_preferences'))).toEqual([]);
  await page.mouse.up();
  await assertColumnWriteFailure(page);
  await setFailures(page,{viewSave:false});
  await page.locator('#columns-feedback .retry').click();
  await expect(page.locator('#columns-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(handle).toHaveAttribute('aria-valuenow',String(before+24));
  const state=await page.evaluate(()=>({columns:window.__SBX_SCREENSHOTS__.view.columns,
    requests:window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='save_view_preferences')}));
  expect(state.columns.sidebar).toBe(before+24);
  expect(state.requests).toHaveLength(2);
  expect(state.requests[0].args).toEqual({view:{columns:{sidebar:before+24}}});
  expect(state.requests[0].args).toEqual(state.requests[1].args);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Erfolgreiches Speichern der Größen erhält den offenen Theme-Speicherfehler und die anschließende Theme-Wiederholung erhält die Größen',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await setFailures(page,{viewSave:true});
  await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();
  await page.keyboard.press('ArrowRight');
  await assertColumnWriteFailure(page);
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  const theme=testInfo.project.name==='dark'?'light':'dark';
  await assertThemeWriteFailure(page);
  await setFailures(page,{viewSave:false});
  await page.locator('#columns-feedback .retry').click();
  await expect(page.locator('#columns-feedback')).toHaveCount(0);
  await expect(page.locator('#theme-feedback')).toBeVisible();
  await expect(footer(page)).toHaveText('Darstellung nicht gespeichert');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  const columns={...fixtureData.responses.load_preferences.view.columns,sidebar:fixtureData.responses.load_preferences.view.columns.sidebar+10};
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view)).toEqual({theme:testInfo.project.name,columns});
  await page.locator('#theme-feedback .retry').click();
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view)).toEqual({theme,columns});
  await assertHealthyPage(page,{theme,runtimeErrors});
});

for(const order of [
  ['inventory','window','columns'],['window','columns','inventory'],['columns','inventory','window'],
]){
  test(`Mehrfachfehler verschwinden unabhängig in der Reihenfolge ${order.join(' → ')} und erhalten Daten und Eingaben`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-18-multiple-errors');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await page.getByRole('button',{name:'Web',exact:true}).click();
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    const draft='Notiz vor den Mehrfachfehlern, noch nicht gespeichert.';
    await note.fill(draft);
    await scenario.run(page);
    let remaining=['inventory','columns','window'];
    await assertCombinedFailures(page,{remaining});
    for(const id of order){
      const before=await apiCallCounts(page);
      const failureKey={inventory:'inventory',columns:'viewSave',window:'windowTheme'}[id];
      const command={inventory:'inventory',columns:'save_view_preferences',window:'plugin:window|set_theme'}[id];
      await setFailures(page,{[failureKey]:false});
      await page.locator(`#${id}-feedback .retry`).click();
      remaining=remaining.filter(active=>active!==id);
      await assertCombinedFailures(page,{remaining});
      expect(await apiCallCounts(page)).toEqual({...before,[command]:before[command]+1});
      if(id==='inventory'){
        await expect(page.locator('.main h1')).toHaveText('Web');
        await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
        await expect(note).toHaveValue(draft);
      }
    }
    await expect(note).toHaveValue(draft);
    const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,view:window.__SBX_SCREENSHOTS__.view,
      requests:window.__SBX_SCREENSHOTS__.requests}));
    const {view,...settings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(settings);
    expect(state.view).toEqual({...view,theme:testInfo.project.name,columns:{...view.columns,sidebar:view.columns.sidebar+10}});
    expect(state.requests.filter(writesOrganization)).toEqual([]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

for(const first of ['theme','window']){
  test(`Mehrfachfehler mit Theme und Fensterrahmen: „${first}“ wiederholt ausschließlich die zugehörige Aktion`,async({page,baseURL},testInfo)=>{
    const scenario=scenarioById('error-18-multiple-errors');
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await scenario.run(page);
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.windowApplying=true;});
    await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
    const theme=testInfo.project.name==='dark'?'light':'dark';
    await assertCombinedFailures(page,{remaining:['theme','inventory','columns','window'],activity:'Fensterrahmen wird angepasst …'});
    await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishWindowApplying==='function');
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishWindowApplying());
    let remaining=['theme','inventory','columns','window'];
    await assertCombinedFailures(page,{remaining});
    await setFailures(page,{viewSave:false,windowTheme:false});
    for(const id of [first,first==='theme'?'window':'theme','columns','inventory']){
      const before=await apiCallCounts(page);
      const command={inventory:'inventory',columns:'save_view_preferences',theme:'save_view_preferences',window:'plugin:window|set_theme'}[id];
      if(id==='inventory')await setFailures(page,{inventory:false});
      await page.locator(`#${id}-feedback .retry`).click();
      remaining=remaining.filter(active=>active!==id);
      await assertCombinedFailures(page,{remaining});
      expect(await apiCallCounts(page)).toEqual({...before,[command]:before[command]+1});
    }
    const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,view:window.__SBX_SCREENSHOTS__.view}));
    const {view,...settings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(settings);
    expect(state.view).toEqual({...view,theme,columns:{...view.columns,sidebar:view.columns.sidebar+10}});
    await assertHealthyPage(page,{theme,runtimeErrors});
  });
}

test('Mehrfachfehler mit Timeout lassen Wiederholungen bedienbar und Daten bis zur erfolgreichen Sandbox-Abfrage gesperrt',async({page,baseURL},testInfo)=>{
  const scenario={options:{failures:{windowTheme:true}}};
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await setFailures(page,{viewSave:true});
  await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();
  await page.keyboard.press('ArrowRight');
  await assertColumnWriteFailure(page);
  await setFailures(page,{inventory:'timeout'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertCombinedFailures(page,{inventory:'timeout'});
  await page.locator('#inventory-feedback .retry').click();
  await assertCombinedFailures(page,{inventory:'timeout'});
  await setFailures(page,{viewSave:false,windowTheme:false});
  await page.locator('#columns-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:['inventory','window'],inventory:'timeout'});
  await page.locator('#window-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:['inventory'],inventory:'timeout'});
  await setFailures(page,{inventory:false});
  await page.locator('#inventory-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:[]});
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Mehrfachfehler folgen bei unterschiedlichen Auslösern der tatsächlichen Reihenfolge ihres Auftretens',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await setFailures(page,{viewSave:true});
  await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();
  await page.keyboard.press('ArrowRight');
  await assertColumnWriteFailure(page);
  await setFailures(page,{viewSave:false,windowTheme:true});
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  const theme=testInfo.project.name==='dark'?'light':'dark';
  await assertCombinedFailures(page,{remaining:['window','columns']});
  await setFailures(page,{inventory:'daemon'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  let remaining=['inventory','window','columns'];
  await assertCombinedFailures(page,{remaining});
  await setFailures(page,{windowTheme:false,inventory:false});
  for(const id of ['inventory','window','columns']){
    await page.locator(`#${id}-feedback .retry`).click();
    remaining=remaining.filter(active=>active!==id);
    await assertCombinedFailures(page,{remaining});
  }
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Mehrfachfehler: Sichtbare Fehler behalten bei fehlgeschlagenen Wiederholungen ihre Position und behobene Fehler erscheinen bei erneutem Auftreten oben',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-18-multiple-errors');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  let remaining=['inventory','columns','window'];
  await assertCombinedFailures(page,{remaining});
  for(const id of ['columns','window','inventory']){
    const before=await apiCallCounts(page);
    const command={inventory:'inventory',columns:'save_view_preferences',window:'plugin:window|set_theme'}[id];
    await page.locator(`#${id}-feedback .retry`).click();
    await assertCombinedFailures(page,{remaining});
    expect(await apiCallCounts(page)).toEqual({...before,[command]:before[command]+1});
    if(id==='window'){
      const calls=await apiCallCounts(page);
      await page.getByRole('button',{name:'Seitenleiste umschalten',exact:true}).click();
      await page.getByRole('button',{name:'Seitenleiste umschalten',exact:true}).click();
      await assertCombinedFailures(page,{remaining});
      expect(await apiCallCounts(page)).toEqual(calls);
    }
  }
  await setFailures(page,{viewSave:false});
  await page.locator('#columns-feedback .retry').click();
  remaining=['inventory','window'];
  await assertCombinedFailures(page,{remaining});
  await setFailures(page,{inventory:false});
  await page.locator('#inventory-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:['window']});
  await setFailures(page,{viewSave:true});
  await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();
  await page.keyboard.press('ArrowRight');
  await assertCombinedFailures(page,{remaining:['columns','window']});
  await setFailures(page,{inventory:'daemon'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  remaining=['inventory','columns','window'];
  await assertCombinedFailures(page,{remaining});
  await page.locator('#window-feedback .retry').click();
  await assertCombinedFailures(page,{remaining});
  await setFailures(page,{viewSave:false,windowTheme:false,inventory:false});
  for(const id of ['inventory','columns','window']){
    await page.locator(`#${id}-feedback .retry`).click();
    remaining=remaining.filter(active=>active!==id);
    await assertCombinedFailures(page,{remaining});
  }
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Mehrfachfehler: Ein sichtbarer Terminalfehler behält seine Position auch nach einem erneut fehlgeschlagenen Start',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{failures:{windowTheme:true}}}});
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await setFailures(page,{launch:true});
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  await expect(page.locator('#launch-feedback')).toBeVisible();
  await setFailures(page,{viewSave:true});
  await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await assertCombinedFailures(page,{remaining:['columns','launch','window']});
  await setFailures(page,{inventory:'missing'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(page.locator('#launch-feedback .retry')).toBeDisabled();
  await setFailures(page,{inventory:null});
  await page.locator('#inventory-feedback .retry').click();
  await expect(page.locator('#inventory-feedback')).toHaveCount(0);
  await page.locator('#launch-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:['columns','launch','window']});
  const launches=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='launch_sandbox').map(request=>request.args));
  expect(launches).toEqual([{name:'web-portal',kind:'start'},{name:'web-portal',kind:'start'}]);
  await setFailures(page,{launch:false});
  await page.locator('#launch-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:['columns','window']});
  await setFailures(page,{viewSave:false,windowTheme:false});
  await page.locator('#columns-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:['window']});
  await page.locator('#window-feedback .retry').click();
  await assertCombinedFailures(page,{remaining:[]});
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const [first,second] of [['inventory','preferences'],['preferences','inventory']]){
  test(`Daten bleiben nach erfolgreicher Prüfung von ${first} bis zur Prüfung von ${second} gesperrt`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    const draft='Noch nicht gespeicherte Notiz';
    await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(draft);
    await setFailures(page,{preferences:'read',inventory:'daemon'});
    await page.locator('.editor button').click();
    await expect(page.locator('#preferences-feedback')).toBeVisible();
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await expect(page.locator('#inventory-feedback')).toBeVisible();
    await assertDataSuspended(page);

    await setFailures(page,{[first]:null});
    await page.locator(`#${first}-feedback .retry`).click();
    await expect(page.locator(`#${first}-feedback`)).toHaveCount(0);
    await assertDataSuspended(page);
    await expect(page.locator('.editor textarea')).toHaveValue(draft);

    await setFailures(page,{[second]:null});
    await page.locator(`#${second}-feedback .retry`).click();
    await expect(page.locator(`#${second}-feedback`)).toHaveCount(0);
    await expect(page.locator('.list')).toHaveJSProperty('inert',false);
    await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
    await expect(page.locator('.editor button')).toBeEnabled();
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Nicht lesbare Einstellungen bleiben nach erfolgreicher Sandbox-Abfrage ausgeblendet und werden nicht überschrieben',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-07-preferences-unreadable');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertPreferencesUnreadable(page);
  await expect(page.locator('.editor')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true,includeHidden:true})).toBeDisabled();
  const writes=(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests)).filter(writesPreferences);
  expect(writes).toEqual([]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const variant of ['timeout','invalid']){
  const assertFailure=variant==='timeout'?assertInventoryTimeout:assertInvalidInventoryResponse;
  test(`Abfragefehler (${variant}) vor der ersten erfolgreichen Abfrage blendet Daten bis zur erfolgreichen Prüfung aus`,async({page,baseURL},testInfo)=>{
    const scenario={options:{failures:{inventory:variant}}};
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    await assertFailure(page,{variant});
    await page.locator('#inventory-feedback .retry').click();
    await assertFailure(page,{variant});
    await setFailures(page,{inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('.sandbox:visible')).toHaveCount(fixtureData.responses.inventory.length);
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

for(const [variant,assertFailure] of Object.entries({
  missing:assertSbxUnavailable,daemon:assertDockerUnavailable,timeout:assertInventoryTimeout,invalid:assertInvalidInventoryResponse,
})){
  test(`Späterer Abfragefehler (${variant}) sperrt geladene Daten für Maus und Tastatur und erhält Eingaben bis zur erfolgreichen Prüfung`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    await page.getByRole('button',{name:'Web',exact:true}).click();
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const draft=fixtureData.responses.load_preferences.entries['web-portal'].note+'\nNoch nicht gespeichert.';
    await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(draft);
    await setFailures(page,{inventory:variant});
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertFailure(page,{hasSnapshot:true,variant});
    await expect(page.locator('.editor textarea')).toHaveValue(draft);
    await expect(page.locator('.sandbox.selected')).toBeVisible();
    await expect(page.locator('.sandbox').first().click({timeout:400})).rejects.toThrow();
    await page.locator('#inventory-feedback summary').click();
    await expect(page.locator('#inventory-feedback pre')).toBeVisible();
    await page.keyboard.press('Tab');
    const inertFocus=await page.evaluate(()=>Boolean(document.activeElement.closest('[inert]')));
    expect(inertFocus).toBe(false);
    await page.locator('#inventory-feedback .retry').click();
    await assertFailure(page,{hasSnapshot:true,variant});
    await setFailures(page,{inventory:null});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback .retry')).toBeDisabled();
    await assertFailure(page,{hasSnapshot:true,variant,activity:'Sandboxes werden aktualisiert …'});
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('.main h1')).toHaveText('Web');
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
    await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
    for(const selector of ['#sidebar','.list','.search','#details','.sidebar-resizer','.details-resizer']){
      await expect(page.locator(selector)).toHaveJSProperty('inert',false);
      await expect(page.locator(selector)).toHaveCSS('opacity','1');
    }
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    const writes=(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests)).filter(isOrganizationChange);
    expect(writes).toEqual([]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

for(const variant of ['timeout','invalid']){
  const assertFailure=variant==='timeout'?assertInventoryTimeout:assertInvalidInventoryResponse;
  test(`Eine zuvor erfolgreich geladene leere Liste zählt beim Abfragefehler (${variant}) als vorhandener Datenstand`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{emptyGroups:true}}});
    await expect(page.locator('.sandbox')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await setFailures(page,{inventory:variant});
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertFailure(page,{hasSnapshot:true,variant});
    await expect(page.locator('.app')).not.toHaveAttribute('data-sbx-unavailable');
    await setFailures(page,{inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Einstellungen neu erstellen verwendet beim Start nur bekannte Sandboxes und speichert das aktuelle Theme',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-06-preferences-invalid');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await verifyScenario(page,{scenario,theme:testInfo.project.name,runtimeErrors});
  const notice=page.locator('#preferences-feedback');
  await notice.locator('.retry').click();
  await expect(notice.locator('.feedback-title')).toHaveText('Einstellungen beschädigt');
  await expect(page.locator('.sandbox')).toHaveCount(fixtureData.responses.inventory.length);
  const theme=testInfo.project.name==='dark'?'light':'dark';
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  const separator=page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true});
  const width=Number(await separator.getAttribute('aria-valuenow'));
  await separator.focus();await page.keyboard.press('ArrowRight');
  const before=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests);
  expect(before.filter(writesPreferences)).toEqual([]);
  await notice.getByRole('button',{name:'Einstellungen neu erstellen',exact:true}).click();
  await expect(notice).toHaveCount(0);
  await expect(footer(page)).toHaveText('Einstellungen neu erstellt.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeEnabled();
  const requests=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests);
  const created=requests.filter(request=>request.command==='recreate_preferences');
  expect(created).toHaveLength(1);
  expect(created[0].args.settings.groups).toEqual([]);
  expect(Object.keys(created[0].args.settings.entries)).toEqual(fixtureData.responses.inventory.map(item=>item.name));
  for(const entry of Object.values(created[0].args.settings.entries))expect(entry).toEqual({group:'',favorite:false,label:'',note:''});
  expect(created[0].args.view.theme).toBe(theme);
  expect(created[0].args.view.columns.sidebar).toBe(width+10);
  expect(requests.filter(request=>request.command==='load_preferences')).toHaveLength(2);
  expect(requests.filter(isOrganizationChange)).toEqual([]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Neuerstellen erhält zuvor geladene Gruppen und Metadaten auch nach Schreibfehler und bewahrt ungespeicherte Eingaben',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-25-cached-preferences-invalid');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await verifyScenario(page,{scenario,theme:testInfo.project.name,runtimeErrors});
  const notice=page.locator('#preferences-feedback');
  const create=notice.getByRole('button',{name:'Einstellungen neu erstellen',exact:true});
  await setFailures(page,{recreate:true});
  await create.click();
  await expect(page.locator('#preferences-create-feedback .feedback-title')).toHaveText('Einstellungen nicht neu erstellt');
  await expect(page.locator('#preferences-create-feedback .feedback-message')).toContainText('Prüfe den Schreibzugriff');
  await expect(page.locator('#preferences-create-feedback pre')).toHaveText(fixtureData.errors.recreate_preferences.message);
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await expect(page.getByRole('textbox',{name:'Anzeigename',exact:true})).toHaveValue('Kundenportal – überarbeitet');
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
  await expect(create).toBeEnabled();
  await setFailures(page,{recreate:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.recreating=true;});
  await create.click();
  await expect(create).toBeDisabled();
  await expect(notice.locator('.retry')).toBeDisabled();
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeDisabled();
  await expect(footer(page)).toHaveText('Einstellungen werden neu erstellt …');
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishRecreating==='function');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishRecreating());
  await expect(notice).toHaveCount(0);
  await expect(page.locator('#preferences-create-feedback')).toHaveCount(0);
  const {view,...settings}=fixtureData.responses.load_preferences;
  const state=await page.evaluate(()=>window.__SBX_SCREENSHOTS__);
  expect(state.settings).toEqual(settings);
  expect(state.view).toEqual({...view,theme:testInfo.project.name});
  const created=state.requests.filter(request=>request.command==='recreate_preferences');
  expect(created).toHaveLength(2);
  for(const request of created)expect(request.args.settings).toEqual(settings);
  expect(state.requests.filter(request=>request.command==='load_preferences')).toHaveLength(1);
  await expect(page.locator('.details h2')).toHaveText(settings.entries['web-portal'].label);
  await expect(page.getByRole('textbox',{name:'Anzeigename',exact:true})).toHaveValue('Kundenportal – überarbeitet');
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(settings.entries['web-portal'].note);
  await expect(page.getByRole('checkbox',{name:'Favorit',exact:true})).toBeChecked();
  await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue(settings.entries['web-portal'].group);
  await expect(page.locator('.editor button')).toBeEnabled();
  await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Erneut prüfen lädt manuell korrigierte Einstellungen ohne Neuerstellen und ohne Seitenneustart',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:scenarioById('error-06-preferences-invalid')});
  await expect(page.locator('#preferences-feedback')).toBeVisible();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await setFailures(page,{preferences:null});
  await page.locator('#preferences-feedback .retry').click();
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  await expect(page.locator('.details h2')).toHaveText(fixtureData.responses.load_preferences.entries['web-portal'].label);
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
  await expect(page.locator('.editor')).toBeVisible();
  const requests=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests);
  expect(requests.filter(request=>request.command==='load_preferences')).toHaveLength(2);
  expect(requests.filter(writesOrganization)).toEqual([]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Erneut prüfen stellt nach einem Lesefehler beim Start das gespeicherte Theme und die Spaltengrößen wieder her',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name==='dark'?'light':'dark';
  const columns={sidebar:250,details:360,detailsHeight:310};
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{failures:{preferences:'read'}}}});
  await expect(page.locator('html')).toHaveAttribute('data-theme',testInfo.project.name);
  await page.evaluate(columns=>{window.__SBX_SCREENSHOTS__.view.columns=columns;},columns);
  await setFailures(page,{preferences:null});
  await page.locator('#preferences-feedback .retry').click();
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await expect(page.getByRole('button',{name:'Dunkle Ansicht'})).toHaveAttribute('aria-pressed',String(theme==='dark'));
  const sidebar=page.getByRole('separator',{name:'Breite der Seitenleiste'});
  await expect(sidebar).toHaveAttribute('aria-valuenow',String(columns.sidebar));
  await expect(page.getByRole('separator',{name:'Breite der Detailansicht'})).toHaveAttribute('aria-valuenow',String(columns.details));
  await expect(page.locator('.app')).toHaveCSS('--details-height',columns.detailsHeight+'px');
  const requests=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests);
  expect(requests.filter(request=>request.command==='plugin:window|set_theme').map(request=>request.args.value))
    .toEqual([testInfo.project.name,theme]);
  expect(requests.filter(request=>request.command==='save_view_preferences')).toEqual([]);
  await sidebar.press('ArrowRight');
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.view)).toEqual({theme,columns:{...columns,sidebar:columns.sidebar+10}});
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Neuerstellte Einstellungen beheben einen unabhängigen SBX-Fehler nicht',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{failures:{preferences:'invalid',inventory:'missing'}}}});
  await expect(page.locator('#preferences-feedback')).toBeVisible();
  await page.getByRole('button',{name:'Einstellungen neu erstellen',exact:true}).click();
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  await assertSbxUnavailable(page);
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const variant of ['read']){
  test(`Lesefehler (${variant}) beim Start blendet Daten trotz erfolgreicher Sandbox-Abfrage bis zur erfolgreichen Prüfung aus`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{failures:{preferences:variant}}}});
    await assertPreferencesUnreadable(page,{variant});
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertPreferencesUnreadable(page,{variant});
    await page.locator('#preferences-feedback .retry').click();
    await assertPreferencesUnreadable(page,{variant});
    await setFailures(page,{preferences:null});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.preferencesLoading=true;});
    await page.locator('#preferences-feedback .retry').click();
    await expect(page.locator('#preferences-feedback .retry')).toBeDisabled();
    await assertPreferencesUnreadable(page,{variant,activity:'Einstellungen werden geladen …'});
    await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishPreferencesLoading==='function');
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishPreferencesLoading());
    await expect(page.locator('#preferences-feedback')).toHaveCount(0);
    await expect(page.locator('.sandbox:visible')).toHaveCount(fixtureData.responses.inventory.length);
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeEnabled();
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    const writes=(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests)).filter(writesPreferences);
    expect(writes).toEqual([]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });

  test(`Lesefehler (${variant}) während der Arbeit sperrt geladene Daten und erhält Auswahl und ungespeicherte Eingaben`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    await page.getByRole('button',{name:'Web',exact:true}).click();
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const draft=fixtureData.responses.load_preferences.entries['web-portal'].note+'\nNoch nicht gespeichert.';
    await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(draft);
    await setFailures(page,{preferences:variant});
    await page.locator('.editor button').click();
    await assertPreferencesUnreadable(page,{hasSnapshot:true,variant});
    await expect(page.locator('.editor textarea')).toHaveValue(draft);
    await expect(page.locator('.sandbox').first().click({timeout:400})).rejects.toThrow();
    await page.locator('#preferences-feedback summary').click();
    await expect(page.locator('#preferences-feedback pre')).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(()=>Boolean(document.activeElement.closest('[inert]')))).toBe(false);
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertPreferencesUnreadable(page,{hasSnapshot:true,variant});
    await page.locator('#preferences-feedback .retry').click();
    await assertPreferencesUnreadable(page,{hasSnapshot:true,variant});
    await setFailures(page,{preferences:null});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.preferencesLoading=true;});
    await page.locator('#preferences-feedback .retry').click();
    await expect(page.locator('#preferences-feedback .retry')).toBeDisabled();
    await assertPreferencesUnreadable(page,{hasSnapshot:true,variant,activity:'Einstellungen werden geladen …'});
    await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishPreferencesLoading==='function');
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishPreferencesLoading());
    await expect(page.locator('#preferences-feedback')).toHaveCount(0);
    await expect(page.locator('.main h1')).toHaveText('Web');
    await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
    await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
    for(const selector of ['#sidebar','.list','.search','#details','.sidebar-resizer','.details-resizer']){
      await expect(page.locator(selector)).toHaveJSProperty('inert',false);
      await expect(page.locator(selector)).toHaveCSS('opacity','1');
    }
    await expect(page.locator('.editor button')).toBeEnabled();
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
    const {view,...settings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(settings);
    expect(state.requests.filter(request=>request.command==='update_sandbox_entry').map(request=>request.args)).toEqual([
      {name:'web-portal',changes:{note:draft}},
    ]);
    expect(state.requests.filter(request=>['save_view_preferences','recreate_preferences'].includes(request.command))).toEqual([]);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

for(const trigger of ['theme','columns']){
  test(`Lesefehler bei ${trigger} sperrt vorhandene Daten und erhält den ausstehenden Speichervorgang`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    await setFailures(page,{preferences:'read'});
    const theme=testInfo.project.name==='dark'?'light':'dark';
    const {view,...settings}=fixtureData.responses.load_preferences;
    const columns={...view.columns,sidebar:view.columns.sidebar+(trigger==='theme'?30:10)};
    if(trigger==='theme'){
      await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
    }else{
      await page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}).focus();
      await page.keyboard.press('ArrowRight');
    }
    await assertPreferencesUnreadable(page,{hasSnapshot:true});
    await expect(page.locator('#theme-feedback,#columns-feedback')).toHaveCount(0);
    const corrected=trigger==='theme'?{columns}:{theme};
    await page.evaluate(patch=>{
      const state=window.__SBX_SCREENSHOTS__;
      state.view={...state.view,...patch};
    },corrected);
    await setFailures(page,{preferences:null});
    await page.locator('#preferences-feedback .retry').click();
    await expect(page.locator('#preferences-feedback')).toHaveCount(0);
    await expect(page.locator('.list')).toHaveJSProperty('inert',false);
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await expect(page.getByRole('separator',{name:'Breite der Seitenleiste'})).toHaveAttribute('aria-valuenow',String(columns.sidebar));
    const pending=page.locator(trigger==='theme'?'#theme-feedback':'#columns-feedback');
    await expect(pending).toBeVisible();
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
    await pending.locator('.retry').click();
    await expect(pending).toHaveCount(0);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    const state=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,settings:window.__SBX_SCREENSHOTS__.settings}));
    expect(state.settings).toEqual(settings);
    expect(state.view).toEqual({theme,columns});
    await assertHealthyPage(page,{theme,runtimeErrors});
  });
}

test('Erfolgreich geladene leere Einstellungen zählen beim späteren Lesefehler als vorhandener Datenstand',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{empty:true}}});
  await expect(page.locator('.sandbox')).toHaveCount(0);
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill('Neues Projekt');
  await setFailures(page,{preferences:'read'});
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await assertPreferencesUnreadable(page,{hasSnapshot:true});
  await expect(page.locator('.app')).not.toHaveAttribute('data-sbx-unavailable');
  await setFailures(page,{preferences:null});
  await page.locator('#preferences-feedback .retry').click();
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  await expect(page.locator('#sidebar')).toHaveJSProperty('inert',false);
  await expect(page.getByRole('textbox',{name:'Gruppenname',exact:true})).toHaveValue('Neues Projekt');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.groups)).toEqual([]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

async function fillOrganization(page,entry){
  await page.getByRole('textbox',{name:'Anzeigename',exact:true}).fill(entry.label);
  await page.getByRole('combobox',{name:'Gruppe',exact:true}).selectOption(entry.group);
  await page.getByRole('checkbox',{name:'Favorit',exact:true}).setChecked(entry.favorite);
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(entry.note);
}

async function expectOrganization(page,entry){
  await expect(page.getByRole('textbox',{name:'Anzeigename',exact:true})).toHaveValue(entry.label);
  await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue(entry.group);
  await expect(page.getByRole('checkbox',{name:'Favorit',exact:true})).toBeChecked({checked:entry.favorite});
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(entry.note);
}

test('Der Organisationseditor sendet nur geänderte Felder und übernimmt neuere gespeicherte Werte',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const name='web-portal';
  const original=fixtureData.responses.load_preferences.entries[name];
  await page.locator('.sandbox[data-sandbox-name="web-portal"]').click();
  const save=page.locator('.editor').getByRole('button',{name:'Speichern',exact:true});
  const note=page.getByRole('textbox',{name:'Notizen',exact:true});
  await note.fill('Entwurf');
  await note.fill(original.note);
  await expect(save).toBeDisabled();

  await note.clear();
  await page.getByRole('checkbox',{name:'Favorit',exact:true}).uncheck();
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.settings.entries['web-portal'].label='Neuer Anzeigename';});
  await save.click();
  const expected={...original,label:'Neuer Anzeigename',note:'',favorite:false};
  await expectOrganization(page,expected);
  await expect(save).toBeDisabled();
  const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(state.settings.entries[name]).toEqual(expected);
  expect(state.requests.filter(isOrganizationChange)).toEqual([
    {command:'update_sandbox_entry',args:{name,changes:{note:'',favorite:false}}},
  ]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Sandbox-Speicherfehler bleibt nach anderer erfolgreicher Aktion sichtbar und die Wiederholung speichert aktuelle Eingaben',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-08-save-organization');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertOrganizationFailure(page);
  const current=fixtureData.variants.organizationEdit;
  await fillOrganization(page,current);
  const error=page.locator('#organization-feedback-web-portal');
  await error.locator('summary').click();
  await expect(error.locator('pre')).toBeVisible();
  await error.locator('.retry').click();
  await assertOrganizationFailure(page);
  await expectOrganization(page,current);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'])).toEqual(fixtureData.responses.load_preferences.entries['web-portal']);
  await setFailures(page,{save:false});
  await scenarioById('16-new-group').run(page);
  const groupName=await page.getByRole('textbox',{name:'Gruppenname',exact:true}).inputValue();
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await expect(page.getByRole('button',{name:groupName,exact:true})).toBeVisible();
  await assertOrganizationFailure(page);
  await expectOrganization(page,current);
  await error.locator('.retry').click();
  await expect(error).toHaveCount(0);
  await expect(footer(page)).toHaveText('Gespeichert.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
  const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(state.settings.entries['web-portal']).toEqual(current);
  expect(storedGroupIds(state.settings,groupName)).toHaveLength(1);
  const updates=state.requests.filter(request=>request.command==='update_sandbox_entry');
  expect(updates).toHaveLength(3);
  expect(updates.at(-1).args).toEqual({name:'web-portal',changes:current});
  expect(state.requests.filter(request=>request.command==='create_group')).toHaveLength(1);
  await expect(page.locator('.details h2')).toHaveText(current.label);
  await expect(page.locator('.sandbox.selected')).toContainText(current.label);
  await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeDisabled();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Sandbox-Wechsel erhält fehlgeschlagene Eingaben und Wiederholen übernimmt bereits gespeicherte andere Sandbox-Änderungen',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-08-save-organization');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  const current=fixtureData.variants.organizationEditDuringSave;
  await fillOrganization(page,current);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await assertOrganizationFailure(page,{inEditor:false});
  await setFailures(page,{save:false});
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(fixtureData.variants.organizationEdit.note);
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await assertOrganizationFailure(page,{inEditor:false});
  const other=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['launcher-dev']);
  expect(other.note).toBe(fixtureData.variants.organizationEdit.note);
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await expectOrganization(page,current);
  await assertOrganizationFailure(page);
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await page.locator('.main #organization-feedback-web-portal .retry').click();
  await expect(page.locator('#organization-feedback-web-portal')).toHaveCount(0);
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(settings.entries['web-portal']).toEqual(current);
  expect(settings.entries['launcher-dev']).toEqual(other);
  await expect(page.locator('.sandbox.selected')).toContainText('launcher-dev');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await expectOrganization(page,current);
  await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeDisabled();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Weitere Eingaben während einer Speicherwiederholung bleiben als ungespeicherte Änderungen erhalten',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-08-save-organization');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  const submitted=fixtureData.variants.organizationEdit;
  // Select the original group again while the change to Desktop is still being saved.
  const next={...fixtureData.variants.organizationEditDuringSave,group:groupIds.Web};
  await fillOrganization(page,submitted);
  await setFailures(page,{save:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.saving=true;});
  const error=page.locator('#organization-feedback-web-portal');
  await error.locator('.retry').click();
  await expect(error.locator('.retry')).toBeDisabled();
  await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeDisabled();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await fillOrganization(page,next);
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishSaving==='function');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishSaving());
  await expect(error).toHaveCount(0);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'])).toEqual(submitted);
  await expectOrganization(page,next);
  await expect(page.getByText('Ungespeicherte Änderungen',{exact:true})).toBeVisible();
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await expectOrganization(page,next);
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'])).toEqual(next);
  await expect(page.getByText('Ungespeicherte Änderungen',{exact:true})).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Speichern im Formular wiederholt einen fehlgeschlagenen Versuch mit dem aktuellen Stand',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-08-save-organization');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  const current=fixtureData.variants.organizationEdit;
  await fillOrganization(page,current);
  await setFailures(page,{save:false});
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect(page.locator('#organization-feedback-web-portal')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'])).toEqual(current);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Gruppen-Speicherfehler bleibt nach anderer erfolgreicher Aktion sichtbar und Wiederholen verwendet aktuelle Eingaben',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-09-save-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertGroupCreateFailure(page);
  const name=fixtureData.variants.groupCreate.correctedName;
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill(name);
  const error=page.locator('#group-create-feedback');
  await error.locator('summary').click();
  await expect(error.locator('pre')).toBeVisible();
  await error.locator('.retry').click();
  await assertGroupCreateFailure(page);
  await expect(page.getByRole('textbox',{name:'Gruppenname',exact:true})).toHaveValue(name);
  expect(storedGroupIds(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings),name)).toHaveLength(0);
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await setFailures(page,{save:false});
  const note=fixtureData.variants.organizationEdit.note;
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(note);
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeDisabled();
  await assertGroupCreateFailure(page);
  await error.locator('.retry').click();
  await expect(error).toHaveCount(0);
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('footer .feedback-error-icon')).toHaveCount(0);
  const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(storedGroupIds(state.settings,name)).toHaveLength(1);
  expect(state.settings.entries['web-portal'].note).toBe(note);
  const saves=state.requests.filter(request=>request.command==='create_group');
  expect(saves).toHaveLength(3);
  expect(state.requests.filter(request=>request.command==='update_sandbox_entry').map(request=>request.args)).toEqual([
    {name:'web-portal',changes:{note}},
  ]);
  expect(saves.at(-1).args).toEqual({name});
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Fehlgeschlagene Untergruppe behält ihren Namen und Elternknoten bei Navigation und ausgeblendeter Seitenleiste',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{failures:{save:true}}}});
  await scenarioById('17-new-subgroup').run(page);
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await assertGroupCreateFailure(page);
  const input=page.getByRole('textbox',{name:'Gruppenname',exact:true});
  const previous=await input.inputValue();
  await page.locator('.sidebar .nav').filter({hasText:'Favoriten'}).click();
  await expect(input).toHaveValue(previous);
  await assertGroupCreateFailure(page);
  const name=fixtureData.variants.groupCreate.correctedName;
  const parent=fixtureData.variants.groupCreate.parent;
  await input.fill(name);
  const feedback=page.locator('#sidebar #group-create-feedback');
  const toggle=page.getByRole('button',{name:'Seitenleiste umschalten',exact:true});
  await feedback.locator('summary').click();
  await toggle.click();
  await assertGroupCreateFailure(page,{sidebarVisible:false});
  await toggle.click();
  await assertGroupCreateFailure(page);
  await expect(feedback.locator('details')).toHaveAttribute('open');
  await expect(input).toHaveValue(name);
  await setFailures(page,{save:false});
  await feedback.locator('.retry').click();
  await expect(page.locator('#group-create-feedback')).toHaveCount(0);
  await expect(page.locator('.main h1')).toHaveText('Favoriten');
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  const [id]=storedGroupIds(settings,name,parent);
  expect(id).toBeTruthy();
  expect(settings.groupParents[id]).toBe(parent);
  const attempts=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(request=>request.command==='create_group'));
  expect(attempts.map(request=>request.args)).toEqual([{name:previous,parent},{name,parent}]);
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name:`${settings.groupNames[parent]} › ${name}`,exact:true})).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Laufende Gruppen-Wiederholung sperrt Eingabe und Buttons und legt die Gruppe genau einmal an',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-09-save-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  const name=fixtureData.variants.groupCreate.correctedName;
  const input=page.getByRole('textbox',{name:'Gruppenname',exact:true});
  await input.fill(`  ${name}  `);
  await setFailures(page,{save:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.saving=true;});
  await page.locator('#group-create-feedback .retry').click();
  await expect(input).toBeDisabled();
  await expect(footer(page)).toHaveText('Gruppe wird angelegt …');
  await expect(page.locator('#group-create-feedback .retry')).toBeDisabled();
  await expect(page.getByRole('button',{name:'Gruppe speichern',exact:true})).toBeDisabled();
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await page.locator('.sidebar .nav').filter({hasText:'Favoriten'}).click();
  await expect(input).toHaveValue(`  ${name}  `);
  expect(storedGroupIds(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings),name)).toHaveLength(0);
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishSaving==='function');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishSaving());
  await expect(page.locator('#group-create-feedback')).toHaveCount(0);
  await expect(page.locator('.group-form')).toHaveCount(0);
  const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(storedGroupIds(state.settings,name)).toHaveLength(1);
  expect(state.requests.filter(request=>request.command==='create_group')).toHaveLength(2);
  await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(page.locator('.main h1')).toHaveText('Favoriten');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Abbrechen einer fehlgeschlagenen Gruppeneingabe entfernt den Fehler und speichert keine Gruppe',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-09-save-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertGroupCreateFailure(page);
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).press('Escape');
  await expect(page.locator('#group-create-feedback')).toHaveCount(0);
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeFocused();
  const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(state.settings.groups).toEqual(fixtureData.responses.load_preferences.groups);
  expect(state.requests.filter(request=>request.command==='create_group')).toHaveLength(1);
  await expect(footer(page)).not.toContainText('Gruppe nicht gespeichert');
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Gruppenname',exact:true})).toHaveValue('');
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Doppelter Gruppenname markiert und fokussiert die Eingabe ohne Schreibaufruf und verschwindet nach Korrektur',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-10-duplicate-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertGroupNameConflict(page);
  const toggle=page.getByRole('button',{name:'Seitenleiste umschalten',exact:true});
  await toggle.click();
  await expect(page.locator('.main #group-create-feedback')).toHaveCount(0);
  await expect(page.locator('#sidebar #group-create-feedback .feedback-title')).toHaveText('Gruppe bereits vorhanden');
  await expect(footer(page)).toHaveText('Gruppe bereits vorhanden');
  await toggle.click();
  await assertGroupNameConflict(page);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='create_group'))).toEqual([]);
  const input=page.getByRole('textbox',{name:'Gruppenname',exact:true});
  const name=fixtureData.variants.groupCreate.correctedName;
  await input.fill(name);
  await expect(page.locator('#group-create-feedback')).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-invalid','true');
  await input.press('Enter');
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='create_group'))).toHaveLength(1);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Ein erst im Backend erkannter Namenskonflikt bleibt im Formular korrigierbar',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await scenarioById('16-new-group').run(page);
  const input=page.getByRole('textbox',{name:'Gruppenname',exact:true});
  const name=await input.inputValue();
  await page.evaluate(name=>{
    const settings=window.__SBX_SCREENSHOTS__.settings;
    const id='group-'+crypto.randomUUID();
    settings.groups.push(id);
    settings.groupNames[id]=name;
  },name);
  await input.press('Enter');
  await assertGroupNameConflict(page);
  await expect(input).toHaveValue(name);
  await input.fill('Korrigiert');
  await input.press('Enter');
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Korrigiert',exact:true})).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Geschwisternamen bleiben auch nach Navigation ungültig und Korrekturen behalten den gewählten Elternknoten',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await scenarioById('17-new-subgroup').run(page);
  const input=page.getByRole('textbox',{name:'Gruppenname',exact:true});
  await input.fill(fixtureData.variants.sharedGroup.name);
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await assertGroupNameConflict(page);
  await input.fill(fixtureData.variants.sharedGroup.name+' ');
  await expect(page.locator('#group-create-feedback')).toBeVisible();
  await page.getByRole('button',{name:'Desktop',exact:true}).click();
  await expect(input).toHaveAttribute('aria-invalid','true');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='create_group'))).toEqual([]);
  const name=fixtureData.variants.groupCreate.correctedName;
  await input.fill(name);
  await expect(page.locator('#group-create-feedback')).toHaveCount(0);
  await input.press('Enter');
  await expect(page.locator('.group-form')).toHaveCount(0);
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(storedGroupIds(settings,name,fixtureData.variants.groupCreate.parent)).toHaveLength(1);
  await expect(page.locator('.main h1')).toHaveText('Desktop');
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Gleiche Untergruppennamen unter verschiedenen Eltern erhalten getrennte Kennungen und eindeutige Sandbox-Zuordnungen',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const group=fixtureData.variants.sharedGroup;
  await page.getByRole('button',{name:fixtureData.responses.load_preferences.groupNames[group.parent],exact:true}).click();
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill(group.name);
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Desktop › Backend',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toBeVisible();
  const created=await page.evaluate(({name,parent})=>{
    const settings=window.__SBX_SCREENSHOTS__.settings;
    return settings.groups.find(id=>settings.groupNames[id]===name&&settings.groupParents?.[id]===parent);
  },{name:group.name,parent:group.parent});
  expect(created).toBeTruthy();
  expect(created).not.toBe(fixtureData.responses.load_preferences.entries['api-service'].group);
  await page.locator('.sandbox').filter({hasText:group.sandbox}).click();
  await page.getByRole('combobox',{name:'Gruppe',exact:true}).selectOption({label:'Desktop › Backend'});
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect(page.locator('.editor').getByRole('button',{name:'Speichern',exact:true})).toBeDisabled();
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(settings.entries[group.sandbox]).toEqual({...fixtureData.responses.load_preferences.entries[group.sandbox],group:created});
  expect(settings.entries['api-service'].group).toBe(fixtureData.responses.load_preferences.entries['api-service'].group);
  await expect(page.locator('.details .meta').filter({hasText:'Gruppe'}).locator('strong')).toHaveText('Desktop › Backend');
  await expect(page.locator('.app')).not.toContainText(created);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Eine Gruppe darf wie ihr Elternknoten heißen und ein bisheriger Untergruppenname kann auch auf oberster Ebene angelegt werden',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const parent=fixtureData.responses.load_preferences.groupNames[fixtureData.variants.groupCreate.parent];
  await page.getByRole('button',{name:parent,exact:true}).click();
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill(parent);
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name:`${parent} › ${parent}`,exact:true})).toBeVisible();
  await page.locator('#sidebar').getByRole('button',{name:/^Alle \d+$/}).click();
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  const name=fixtureData.variants.sharedGroup.name;
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill(name);
  await page.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await expect(page.locator('.group-form')).toHaveCount(0);
  await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toBeVisible();
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(new Set(settings.groups).size).toBe(settings.groups.length);
  const root=settings.groups.find(id=>settings.groupNames[id]===name&&!settings.groupParents?.[id]);
  expect(root).toBeTruthy();
  expect(root).not.toBe(fixtureData.responses.load_preferences.entries['api-service'].group);
  expect(settings.entries['api-service'].group).toBe(fixtureData.responses.load_preferences.entries['api-service'].group);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Filter, Suche und Löschen unterscheiden gleichnamige Gruppen und erhalten den anderen Zweig',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{sharedGroupNames:true}}});
  const group=fixtureData.variants.sharedGroup;
  await page.getByRole('button',{name:'Web › Backend',exact:true}).click();
  await expect(page.locator('.sandbox')).toHaveCount(1);
  await expect(page.locator('.sandbox')).toContainText('api-service');
  await page.getByRole('button',{name:'Desktop › Backend',exact:true}).click();
  await expect(page.locator('.sandbox')).toHaveCount(1);
  await expect(page.locator('.sandbox')).toContainText(group.sandbox);
  await page.locator('#sidebar').getByRole('button',{name:/^Alle \d+$/}).click();
  const search=page.getByRole('textbox',{name:'Sandboxes suchen',exact:true});
  await search.fill('Desktop › Backend');
  await expect(page.locator('.sandbox')).toHaveCount(1);
  await expect(page.locator('.sandbox')).toContainText(group.sandbox);
  await search.fill('');
  await page.locator('.sandbox').filter({hasText:group.sandbox}).click();
  await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
  await page.getByRole('button',{name:'Gruppe Desktop › Backend löschen',exact:true}).click();
  await page.getByRole('button',{name:'Löschen von Desktop › Backend und allen Untergruppen bestätigen',exact:true}).click();
  await expect(page.getByRole('button',{name:'Desktop › Backend',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toBeVisible();
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(settings.groups).not.toContain(group.id);
  expect(settings.groupNames[group.id]).toBeUndefined();
  expect(settings.entries[group.sandbox].group).toBe(group.parent);
  expect(settings.entries['api-service']).toEqual(fixtureData.responses.load_preferences.entries['api-service']);
  await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue(group.parent);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Geladene Einstellungen bleiben beim erstmaligen Theme-Speicherfehler verfügbar',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-19-initial-theme-save');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  const original=fixtureData.responses.load_preferences;
  const entry=original.entries['web-portal'];
  await expect(page.getByRole('separator',{name:'Breite der Seitenleiste',exact:true}))
    .toHaveAttribute('aria-valuenow',String(original.view.columns.sidebar));
  await expect(page.getByRole('separator',{name:'Breite der Detailansicht',exact:true}))
    .toHaveAttribute('aria-valuenow',String(original.view.columns.details));
  await expect(page.locator('.editor')).toBeVisible();
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toBeVisible();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await expect(page.getByLabel('Anzeigename',{exact:true})).toHaveValue(entry.label);
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(entry.note);
  await expect(page.getByRole('checkbox',{name:'Favorit',exact:true})).toBeChecked();
  await expect(page.getByRole('combobox',{name:'Gruppe',exact:true})).toHaveValue(entry.group);
  await expect(page.getByLabel('Anzeigename',{exact:true})).toBeEditable();
  await expect(page.getByRole('checkbox',{name:'Favorit',exact:true})).toBeEnabled();
  const note=page.getByRole('textbox',{name:'Notizen',exact:true});
  const draft=entry.note+'\nNoch nicht gespeichert.';
  await note.fill(draft);
  await page.getByRole('button',{name:'Web',exact:true}).click();
  await page.locator('.sandbox').filter({hasText:'api-service'}).click();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await expect(note).toHaveValue(draft);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertThemeWriteFailure(page);
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  await expect(page.locator('#theme-feedback')).toBeVisible();
  await expect(page.locator('#theme-feedback .feedback-message')).toContainText('Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.');
  await expect(page.locator('#theme-feedback pre')).toHaveText(fixtureData.errors.save_view_preferences.message);
  await page.locator('#theme-feedback summary').click();
  await expect(page.locator('#theme-feedback pre')).toBeVisible();
  await expect(footer(page)).toHaveText('Darstellung nicht gespeichert');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  const savedBeforeRetry=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  const {view,...settings}=original;
  expect(savedBeforeRetry).toEqual(settings);

  await page.locator('#theme-feedback .retry').click();
  await assertThemeWriteFailure(page);
  await expect(note).toHaveValue(draft);
  await setFailures(page,{viewSave:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.viewSaving=true;});
  await page.locator('#theme-feedback .retry').click();
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishViewSaving==='function');
  await assertThemeWriteFailure(page,{activity:'Darstellung wird gespeichert …'});
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishViewSaving());
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(note).toHaveValue(draft);
  const saved=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(saved.view).toEqual({...view,theme:testInfo.project.name});
  expect(saved.settings).toEqual(settings);
  expect(saved.requests.filter(request=>request.command==='load_preferences')).toHaveLength(1);
  expect(saved.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args)).toEqual([
    {view:{theme:testInfo.project.name}},
    {view:{theme:testInfo.project.name}},
    {view:{theme:testInfo.project.name}},
  ]);
  expect(saved.requests.filter(isOrganizationChange)).toEqual([]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Systemdarstellung wird beim ersten Start gespeichert und geladene Einstellungen bleiben erhalten',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{noSavedTheme:true}}});
  await expect(page.locator('.editor')).toBeVisible();
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  const {view,...settings}=fixtureData.responses.load_preferences;
  const saved=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
  expect(saved.view).toEqual({...view,theme:testInfo.project.name});
  expect(saved.settings).toEqual(settings);
  expect(saved.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args)).toEqual([{view:{theme:testInfo.project.name}}]);
  expect(saved.requests.filter(isOrganizationChange)).toEqual([]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Erstmaliger Theme-Speicherfehler wiederholt nach einem Themewechsel die aktuell aktive Darstellung',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-19-initial-theme-save');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await assertThemeWriteFailure(page);
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  const theme=testInfo.project.name==='dark'?'light':'dark';
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await assertThemeWriteFailure(page);
  await setFailures(page,{viewSave:false});
  await page.locator('#theme-feedback .retry').click();
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const state=await page.evaluate(()=>({view:window.__SBX_SCREENSHOTS__.view,settings:window.__SBX_SCREENSHOTS__.settings,
    requests:window.__SBX_SCREENSHOTS__.requests}));
  const {view,...settings}=fixtureData.responses.load_preferences;
  expect(state.view).toEqual({...view,theme});
  expect(state.settings).toEqual(settings);
  expect(state.requests.filter(request=>request.command==='load_preferences')).toHaveLength(1);
  expect(state.requests.filter(request=>request.command==='save_view_preferences').map(request=>request.args))
    .toEqual([{view:{theme:testInfo.project.name}},{view:{theme}},{view:{theme}}]);
  expect(state.requests.filter(writesOrganization)).toEqual([]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Erstmaliger Theme-Speicherfehler erhält den unabhängigen SBX-Fehler und gibt geladene Daten nach dessen Behebung frei',async({page,baseURL},testInfo)=>{
  const scenario={options:{noSavedTheme:true,failures:{viewSave:true,inventory:'missing'}}};
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await assertSbxUnavailable(page);
  await expect(page.locator('#theme-feedback')).toBeVisible();
  const cards=page.locator('.main > .feedback');
  await expect.poll(()=>cards.evaluateAll(elements=>elements.map(element=>element.id))).toEqual(['inventory-feedback','theme-feedback']);
  await page.locator('#theme-feedback .retry').click();
  await expect.poll(()=>cards.evaluateAll(elements=>elements.map(element=>element.id))).toEqual(['inventory-feedback','theme-feedback']);
  await assertSbxUnavailable(page);
  await setFailures(page,{viewSave:false});
  await page.locator('#theme-feedback .retry').click();
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await assertSbxUnavailable(page);
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await setFailures(page,{inventory:false});
  await page.locator('#inventory-feedback .retry').click();
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('.sandbox:visible')).toHaveCount(fixtureData.responses.inventory.length);
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  const original=fixtureData.responses.load_preferences.entries['web-portal'];
  await expect(page.getByLabel('Anzeigename',{exact:true})).toHaveValue(original.label);
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(original.note);
  await expect(page.getByRole('checkbox',{name:'Favorit',exact:true})).toBeChecked();
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Escape und Fokusverlust brechen die Löschbestätigung einer Gruppe ohne Schreibzugriff ab',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
  const remove=page.getByRole('button',{name:'Gruppe Web löschen',exact:true});
  const confirm=page.getByRole('button',{name:'Löschen von Web und allen Untergruppen bestätigen',exact:true});
  for(const key of ['Escape','Tab']){
    await remove.click();
    await expect(confirm).toBeFocused();
    await confirm.press(key);
    await expect(remove).toBeVisible();
    await expect(confirm).toHaveCount(0);
  }
  await expect(remove).not.toBeFocused();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='delete_group'))).toHaveLength(0);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Während einer Gruppenlöschung bleiben Start und Kopieren unabhängig bedienbar',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.getByRole('button',{name:'Web › Backend',exact:true}).click();
  await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
  await page.evaluate(()=>{Object.assign(window.__SBX_SCREENSHOTS__,{saving:true,launching:{start:true},copying:true});});
  await confirmGroupDeletion(page,'Web › Backend');
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishSaving==='function');
  const open=page.getByRole('button',{name:'Öffnen',exact:true});
  const shell=page.getByRole('button',{name:'Linux-Shell',exact:true});
  const copy=page.getByRole('button',{name:'Startbefehl kopieren',exact:true});
  const add=page.getByRole('button',{name:'Neue Gruppe',exact:true});
  await expect(add).toBeDisabled();
  await expect(open).toBeEnabled();
  await expect(shell).toBeEnabled();
  await page.locator('.sandbox.selected').dblclick();
  await expect(open).toBeDisabled();
  await expect(shell).toBeEnabled();
  await page.locator('.sandbox.selected').dblclick();
  await copy.click();
  await expect(copy).toBeDisabled();
  await expect(page.getByRole('button',{name:'Shell-Befehl kopieren',exact:true})).toBeDisabled();
  await expect(footer(page)).toHaveText('Gruppe wird gelöscht …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.start());
  await expect(open).toBeEnabled();
  await expect(copy).toBeDisabled();
  await expect(add).toBeDisabled();
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishSaving());
  await expect(add).toBeEnabled();
  await expect(copy).toBeDisabled();
  await expect(footer(page)).toHaveText('Startbefehl wird kopiert …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishCopying());
  await expect(footer(page)).toHaveText('Kopiert.');
  const requests=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests);
  expect(requests.filter(writesOrganization)).toEqual([{command:'delete_group',args:{groupId:groupIds.Backend}}]);
  expect(requests.filter(r=>r.command==='launch_sandbox').map(r=>r.args)).toEqual([{name:'api-service',kind:'start'}]);
  expect(requests.filter(r=>r.command==='plugin:clipboard-manager|write_text').map(r=>r.args.text)).toEqual(['sbx run --name api-service']);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Eine ausstehende Kopie und ein Shellstart lassen das Speichern von Notizen zu',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  await page.evaluate(()=>{Object.assign(window.__SBX_SCREENSHOTS__,{copying:true,launching:{shell:true}});});
  const copy=page.getByRole('button',{name:'Shell-Befehl kopieren',exact:true});
  const shell=page.getByRole('button',{name:'Linux-Shell',exact:true});
  await copy.click();
  await expect(copy).toBeDisabled();
  await shell.click();
  await expect(shell).toBeDisabled();
  await expect(footer(page)).toHaveText('Linux-Shell wird geöffnet …');
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.saving=true;});
  const note='Notiz während des Shellstarts';
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(note);
  await page.locator('.editor button[type="submit"]').click();
  await expect(footer(page)).toHaveText('Sandbox-Einstellungen werden gespeichert …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishSaving());
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['web-portal'].note)).toBe(note);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishCopying());
  await expect(copy).toBeEnabled();
  await expect(shell).toBeDisabled();
  await expect(footer(page)).toHaveText('Linux-Shell wird geöffnet …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLaunch.shell());
  await expect(footer(page)).toHaveText('Shellstart angefordert.');
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Die Gruppenlöschung aktualisiert Baum, Liste und Details erst nach der Backend-Antwort',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const group=page.getByRole('button',{name:'Web › Backend',exact:true});
  await group.click();
  const selected=page.locator('.sandbox.selected');
  const assignment=page.getByRole('combobox',{name:'Gruppe',exact:true});
  const note=page.getByRole('textbox',{name:'Notizen',exact:true});
  await expect(selected).toHaveAttribute('data-sandbox-name','api-service');
  await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.saving=true;});
  await confirmGroupDeletion(page,'Web › Backend');
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishSaving==='function');
  await expect(group).toBeVisible();
  await expect(page.locator('.main h1')).toHaveText('Web › Backend');
  await expect(assignment).toHaveValue(groupIds.Backend);
  await expect(page.locator('.group-delete:enabled')).toHaveCount(0);
  await note.fill('Entwurf während des Löschens');
  await page.evaluate(()=>{
    const state=window.__SBX_SCREENSHOTS__;
    state.settings.entries['api-service'].label='Aktueller Anzeigename';
    state.finishSaving();
  });
  await expect(group).toHaveCount(0);
  await expect(page.locator('.main h1')).toHaveText('Web');
  await expect(page.locator('.list .section-label')).toHaveText(['Web']);
  await expect(selected).toHaveAttribute('data-sandbox-name','api-service');
  await expect(selected).toContainText('Aktueller Anzeigename');
  await expect(page.locator('.details h2')).toHaveText('Aktueller Anzeigename');
  await expect(assignment).toHaveValue(groupIds.Web);
  await expect(note).toHaveValue('Entwurf während des Löschens');
  await expect(page.locator('.editor button[type="submit"]')).toBeEnabled();
  const writes=(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests)).filter(isOrganizationChange);
  expect(writes).toEqual([{command:'delete_group',args:{groupId:groupIds.Backend}}]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Gruppen-Löschfehler erhält Gruppen und Metadaten bis zur bestätigten Speicherung und sperrt doppelte Wiederholungen',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-21-delete-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertGroupDeleteFailure(page);
  const feedback=page.locator(`#group-delete-feedback-${groupIds.Web}`);
  await expect(feedback.locator('details')).not.toHaveAttribute('open');
  await feedback.locator('summary').click();
  await expect(feedback.locator('pre')).toBeVisible();
  const {view:_,...original}=fixtureData.responses.load_preferences;
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings)).toEqual(original);
  await feedback.locator('.retry').click();
  await assertGroupDeleteFailure(page);
  await expect(page.locator('[id^="group-delete-feedback-"]')).toHaveCount(1);
  await setFailures(page,{save:false});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.saving=true;});
  await feedback.locator('.retry').click();
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishSaving==='function');
  await expect(feedback.locator('.retry')).toBeDisabled();
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeDisabled();
  await expect(page.locator('.group-delete:enabled')).toHaveCount(0);
  await feedback.locator('.retry').evaluate(button=>button.click());
  const writes=(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests)).filter(isOrganizationChange);
  expect(writes).toEqual(Array(3).fill({command:'delete_group',args:{groupId:groupIds.Web}}));
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings)).toEqual(original);
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishSaving());
  await expect(feedback).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Web',exact:true})).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const saved=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(saved.groups).toEqual([groupIds.Desktop,groupIds.Archiv]);
  for(const name of ['web-portal','api-service'])expect(saved.entries[name]).toEqual({...original.entries[name],group:''});
  for(const name of ['launcher-dev','rust-lab','prototype','unknown-state']){
    expect(saved.entries[name]).toEqual({...original.entries[name],group:original.entries[name].group===groupIds.Web?'':original.entries[name].group});
  }
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Gruppen-Löschwiederholung erhält nach dem Fehler gespeicherte Metadaten, neue Gruppen und Zuordnungen und bleibt in der Seitenleiste',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-21-delete-group');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await scenario.run(page);
  await assertGroupDeleteFailure(page);
  await setFailures(page,{save:false});
  await page.locator('.sandbox').filter({hasText:'launcher-dev'}).click();
  const label='Aktueller Anzeigename',note='Zwischenzeitlich gespeicherter Hinweis';
  await page.getByLabel('Anzeigename',{exact:true}).fill(label);
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(note);
  await page.getByRole('checkbox',{name:'Favorit',exact:true}).uncheck();
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['launcher-dev'].label)).toBe(label);
  await assertGroupDeleteFailure(page);
  const newName='Nach dem Löschfehler angelegt';
  await page.getByRole('button',{name:'Neue Gruppe',exact:true}).click();
  await page.getByRole('textbox',{name:'Gruppenname',exact:true}).fill(newName);
  await page.locator('.group-form button').click();
  await expect(page.locator('.group-form')).toHaveCount(0);
  const groups=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  const [newGroup]=storedGroupIds(groups,newName);
  expect(newGroup).toBeTruthy();
  await page.getByRole('combobox',{name:'Gruppe',exact:true}).selectOption(newGroup);
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings.entries['launcher-dev'].group)).toBe(newGroup);
  const before=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,view:window.__SBX_SCREENSHOTS__.view}));
  await page.locator(`#group-delete-feedback-${groupIds.Web} summary`).click();
  await page.getByRole('button',{name:'Seitenleiste umschalten',exact:true}).click();
  await assertGroupDeleteFailure(page,{sidebarVisible:false});
  await page.getByRole('button',{name:'Seitenleiste umschalten',exact:true}).click();
  await assertGroupDeleteFailure(page);
  await expect(page.locator(`#group-delete-feedback-${groupIds.Web} details`)).toHaveAttribute('open');
  await page.locator(`#group-delete-feedback-${groupIds.Web} .retry`).click();
  await expect(page.locator('[id^="group-delete-feedback-"]')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.getByRole('button',{name:newName,exact:true})).toBeVisible();
  const saved=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,view:window.__SBX_SCREENSHOTS__.view}));
  expect(saved.settings.groups).toEqual(before.settings.groups.filter(id=>![groupIds.Web,groupIds.Backend].includes(id)));
  expect(saved.settings.groupNames[newGroup]).toBe(newName);
  for(const [name,entry] of Object.entries(before.settings.entries)){
    expect(saved.settings.entries[name]).toEqual({...entry,group:[groupIds.Web,groupIds.Backend].includes(entry.group)?'':entry.group});
  }
  expect(saved.settings.entries['launcher-dev']).toEqual({group:newGroup,label,note,favorite:false});
  expect(saved.view).toEqual(before.view);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Fehlgeschlagene Löschung einer gleichnamigen Untergruppe betrifft nur ihren Zweig und wechselt nach Erfolg zur übergeordneten Gruppe',async({page,baseURL},testInfo)=>{
  const scenario={options:{sharedGroupNames:true,failures:{save:true}}};
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
  await page.getByRole('button',{name:'Web › Backend',exact:true}).click();
  const before=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
  await confirmGroupDeletion(page,'Web › Backend');
  await assertGroupDeleteFailure(page,{group:groupIds.Backend,path:'Web › Backend'});
  await setFailures(page,{save:false});
  await page.locator(`#group-delete-feedback-${groupIds.Backend} .retry`).click();
  await expect(page.locator('[id^="group-delete-feedback-"]')).toHaveCount(0);
  await expect(page.locator('.main h1')).toHaveText('Web');
  await expect(page.getByRole('button',{name:'Desktop › Backend',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Web › Backend',exact:true})).toHaveCount(0);
  const saved=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  const shared=fixtureData.variants.sharedGroup;
  expect(saved.groups).toEqual(before.groups.filter(id=>id!==groupIds.Backend));
  expect(saved.groupNames[shared.id]).toBe(shared.name);
  expect(saved.groupParents[shared.id]).toBe(shared.parent);
  expect(saved.entries['launcher-dev']).toEqual(before.entries['launcher-dev']);
  expect(saved.entries['api-service']).toEqual({...before.entries['api-service'],group:groupIds.Web});
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

test('Erfolgreiche Löschung einer übergeordneten Gruppe entfernt auch offene Löschfehler ihrer Untergruppen',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario:{options:{failures:{save:true}}}});
  await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
  await confirmGroupDeletion(page,'Web › Backend');
  await assertGroupDeleteFailure(page,{group:groupIds.Backend,path:'Web › Backend'});
  await confirmGroupDeletion(page,'Web');
  await assertGroupDeleteFailure(page);
  await expect(page.locator('#sidebar [id^="group-delete-feedback-"]')).toHaveCount(2);
  await setFailures(page,{save:false});
  await page.locator(`#group-delete-feedback-${groupIds.Web} .retry`).click();
  await expect(page.locator('[id^="group-delete-feedback-"]')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  const settings=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
  expect(settings.groups).toEqual([groupIds.Desktop,groupIds.Archiv]);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});

for(const variant of ['read','invalid']){
  test(`Gruppenlöschung bei ${variant} Einstellungen erhält die geladenen Daten und zeigt den bestehenden Einstellungsfehler`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
    await setFailures(page,{preferences:variant});
    await page.getByRole('button',{name:'Gruppen bearbeiten',exact:true}).click();
    await confirmGroupDeletion(page,'Web');
    if(variant==='read')await assertPreferencesUnreadable(page,{hasSnapshot:true});
    else{
      await expect(page.locator('#preferences-feedback .feedback-title')).toHaveText('Einstellungen beschädigt');
      await expect(page.getByRole('button',{name:'Einstellungen neu erstellen',exact:true})).toBeEnabled();
    }
    await expect(page.locator('[id^="group-delete-feedback-"]')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Web',exact:true,includeHidden:true})).toBeAttached();
    const state=await page.evaluate(()=>({settings:window.__SBX_SCREENSHOTS__.settings,requests:window.__SBX_SCREENSHOTS__.requests}));
    const {view:_,...settings}=fixtureData.responses.load_preferences;
    expect(state.settings).toEqual(settings);
    expect(state.requests.filter(request=>request.command==='delete_group')).toHaveLength(1);
    expect(state.requests.filter(request=>request.command==='recreate_preferences')).toEqual([]);
    await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}
