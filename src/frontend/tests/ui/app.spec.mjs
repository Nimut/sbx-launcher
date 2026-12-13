import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {cases} from './scenarios.mjs';
import {fixtureData} from './fixtures.mjs';
import {inspectFeatures,openApp,setFailures} from './support.mjs';
import {assertHealthyPage,assertSbxUnavailable,assertDockerUnavailable,assertInventoryTimeout,assertInvalidInventoryResponse,verifyScenario} from './assertions.mjs';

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

for(const variant of ['timeout','invalid','invalidFormat','invalidName']){
  const assertFailure=variant==='timeout'?assertInventoryTimeout:assertInvalidInventoryResponse;
  test(`Abfragefehler (${variant}) vor der ersten erfolgreichen Abfrage blendet Daten bis zur erfolgreichen Prüfung aus`,async({page,baseURL},testInfo)=>{
    const scenario={options:{failures:{inventory:variant}}};
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,scenario});
    await assertFailure(page,{variant});
    await page.locator('#inventory-feedback .retry').click();
    await assertFailure(page,{variant});
    await setFailures(page,{inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('.sandbox:visible')).toHaveCount(fixtureData.responses.inventory.length);
    await expect(page.getByRole('button',{name:'Web',exact:true})).toBeVisible();
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

for(const variant of ['timeout','timeoutEnglish','invalid','invalidFormat','invalidName']){
  const assertFailure=variant.startsWith('invalid')?assertInvalidInventoryResponse:assertInventoryTimeout;
  test(`Späterer Abfragefehler (${variant}) sperrt geladene Daten für Maus und Tastatur und erhält Eingaben bis zur erfolgreichen Prüfung`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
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
    await assertFailure(page,{hasSnapshot:true,variant});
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
    const writes=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='save_preferences'));
    expect(writes).toEqual([]);
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

for(const variant of ['timeout','invalid']){
  const assertFailure=variant==='timeout'?assertInventoryTimeout:assertInvalidInventoryResponse;
  test(`Eine zuvor erfolgreich geladene leere Liste zählt beim Abfragefehler (${variant}) als vorhandener Datenstand`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,scenario:{options:{emptyGroups:true}}});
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
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}
