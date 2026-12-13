import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {cases} from './scenarios.mjs';
import {fixtureData} from './fixtures.mjs';
import {inspectFeatures,openApp,setFailures} from './support.mjs';
import {assertHealthyPage,assertSbxUnavailable,assertDockerUnavailable,verifyScenario} from './assertions.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const features=await inspectFeatures(root);
const scenarioById=id=>cases.find(scenario=>scenario.id===id);
const footer=page=>page.locator('footer [role="status"]');

for(const scenario of cases){
  test(`${scenario.id}: ${scenario.title}`,async({page,baseURL},testInfo)=>{
    if(scenario.requires)expect(features[scenario.requires],`${scenario.requires} must remain implemented`).toBe(true);
    const theme=testInfo.project.name;
    const runtimeErrors=await openApp(page,{url:baseURL,theme,features,scenario});
    if(scenario.run)await scenario.run(page,features);
    await verifyScenario(page,{scenario,features,theme,runtimeErrors});
  });
}

test('Docker-Fehler bleibt nach Abschluss eines bereits angeforderten Terminalstarts sichtbar und verschwindet nach Wiederholung',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.busy=true;});
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  await expect(footer(page)).toHaveText('Vorgang wird ausgeführt …');
  await setFailures(page,{inventory:'daemon'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertDockerUnavailable(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishAction());
  await expect(page.locator('.launch-buttons .primary')).toBeEnabled();
  await expect(footer(page)).toHaveText('Docker nicht erreichbar');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await setFailures(page,{inventory:null});
  await page.locator('#inventory-feedback .retry').click();
  await expect(page.locator('#inventory-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('.sandbox')).toHaveCount(fixtureData.responses.inventory.length);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

for(const variant of ['daemon','daemonConnection']){
  test(`Docker nicht erreichbar (${variant}): Daten und ungespeicherte Eingaben bleiben bis zur erfolgreichen Prüfung ausgeblendet`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
    await page.getByRole('button',{name:'Web',exact:true}).click();
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const draft=fixtureData.responses.load_preferences.entries['web-portal'].note+'\nNoch nicht gespeichert.';
    await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(draft);
    await setFailures(page,{inventory:variant});
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertDockerUnavailable(page,variant);
    await expect(page.locator('.editor textarea')).toHaveValue(draft);
    await page.locator('#inventory-feedback summary').click();
    await expect(page.locator('#inventory-feedback pre')).toBeVisible();
    await page.locator('#inventory-feedback .retry').click();
    await assertDockerUnavailable(page,variant);
    await setFailures(page,{inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await expect(page.locator('.main h1')).toHaveText('Web');
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
    await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
    const writes=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='save_preferences'));
    expect(writes).toEqual([]);
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

test('Terminalfehler bleibt nach erfolgreicher Hintergrundaktualisierung sichtbar und ist wiederholbar',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-11-terminal-start');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,scenario});
  await scenario.run(page,features);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(page.locator('#action-feedback')).toBeVisible();
  await expect(footer(page)).toHaveText('Terminalstart fehlgeschlagen');
  await expect(page.locator('footer .feedback-success-icon')).toHaveCount(0);
  await setFailures(page,{launch:false});
  await page.locator('#action-feedback .retry').click();
  await expect(page.locator('#action-feedback')).toHaveCount(0);
  await expect(footer(page)).toHaveText('Terminalstart angefordert.');
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Nicht geladene Einstellungen werden durch erfolgreiche andere Aktionen nicht überschrieben',async({page,baseURL},testInfo)=>{
  const scenario=scenarioById('error-07-preferences-unreadable');
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,scenario});
  await scenario.run(page,features);
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  await expect(footer(page)).toHaveText('Einstellungen nicht geladen');
  await expect(page.locator('.editor')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Neue Gruppe',exact:true})).toBeDisabled();
  const writes=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='save_preferences'||command==='save_view_preferences'));
  expect(writes).toEqual([]);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('SBX fehlt nach dem Laden: Daten werden ausgeblendet und nach Wiederholung mit ungespeicherten Eingaben angezeigt',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
  await page.getByRole('button',{name:'Web',exact:true}).click();
  await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
  const draft=fixtureData.responses.load_preferences.entries['web-portal'].note+'\nNoch nicht gespeichert.';
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(draft);
  await setFailures(page,{inventory:'missing'});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await assertSbxUnavailable(page);
  await expect(page.locator('.editor textarea')).toHaveValue(draft);
  await expect(page.getByRole('button',{name:'Alle Sandboxes',exact:true})).toBeDisabled();
  await page.locator('#inventory-feedback .retry').click();
  await assertSbxUnavailable(page);
  await setFailures(page,{inventory:null});
  await page.locator('#inventory-feedback .retry').click();
  await expect(page.locator('#inventory-feedback')).toHaveCount(0);
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await expect(page.locator('.main h1')).toHaveText('Web');
  await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
  await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
  await expect(page.locator('.editor')).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
  await expect(page.locator('.heading p')).toBeVisible();
  const writes=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='save_preferences'));
  expect(writes).toEqual([]);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});
