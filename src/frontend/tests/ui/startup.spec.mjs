import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {fixtureData,installFixtures} from './fixtures.mjs';
import {inspectFeatures,openApp,setFailures} from './support.mjs';
import {assertHealthyPage} from './assertions.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const features=await inspectFeatures(root);
const state=page=>page.evaluate(()=>({visible:window.__SBX_SCREENSHOTS__.windowVisible,shows:window.__SBX_SCREENSHOTS__.windowShows}));
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

async function assertHidden(page){
  await settle(page);
  expect(await state(page)).toEqual({visible:false,shows:[]});
}

async function firstShow(page){
  await expect.poll(async()=>(await state(page)).shows.length).toBe(1);
  const result=await state(page);
  expect(result.visible).toBe(true);
  return result.shows[0];
}

test('Startfenster bleibt während Einstellungen und Sandbox-Abfrage verborgen und erscheint einmal mit vollständigen Daten',async({page,baseURL},testInfo)=>{
  const runtimeErrors=[];
  page.on('pageerror',error=>runtimeErrors.push(String(error)));
  await page.addInitScript(installFixtures,{theme:testInfo.project.name,features,fixtures:fixtureData,
    options:{preferencesLoading:true,loading:true}});
  await page.goto(baseURL,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishPreferencesLoading==='function');
  await expect(page.locator('.app')).toHaveCount(0);
  await assertHidden(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishPreferencesLoading());
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishLoading==='function');
  await expect(page.locator('.app')).toBeVisible();
  await assertHidden(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  const shown=await firstShow(page);
  expect(shown.rows).toHaveLength(fixtureData.responses.inventory.length);
  expect(shown.selected).toBe(await page.locator('.sandbox').first().getAttribute('data-sandbox-name'));
  expect(shown.detailsVisible).toBe(true);
  expect(shown.errors).toEqual([]);
  expect(shown.loading).toBe(false);
  expect(shown.theme).toBe(testInfo.project.name);
  expect(shown.fonts).toBe('loaded');
  expect(shown.sidebarWidth).toBe('220px');
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishLoading==='function'&&window.__SBX_SCREENSHOTS__.loading);
  expect((await state(page)).visible).toBe(true);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await settle(page);
  expect((await state(page)).shows).toHaveLength(1);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Erstmaliges Speichern des Themes blockiert weder Sandbox-Abfrage noch Fensteranzeige',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{loading:true,options:{noSavedTheme:true,viewSaving:true,loading:true}}});
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishViewSaving==='function');
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishLoading==='function');
  await assertHidden(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  const shown=await firstShow(page);
  expect(shown.rows).toHaveLength(fixtureData.responses.inventory.length);
  expect(shown.errors).toEqual([]);
  expect(shown.loading).toBe(false);
  expect(shown.theme).toBe(testInfo.project.name);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.theme)).toBeUndefined();

  const theme=testInfo.project.name==='dark'?'light':'dark';
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishViewSaving());
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.theme)).toBe(theme);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='save_view_preferences')
    .map(r=>r.args.view.theme))).toEqual([testInfo.project.name,theme]);
  expect((await state(page)).shows).toHaveLength(1);
  await assertHealthyPage(page,{features,theme,runtimeErrors});
});

test('Verspäteter Theme-Speicherfehler bleibt nach der Fensteranzeige wiederholbar',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,features,
    scenario:{options:{noSavedTheme:true,viewSaving:true,failures:{viewSave:true}}}});
  expect((await firstShow(page)).errors).toEqual([]);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishViewSaving());
  await expect(page.locator('#theme-feedback .feedback-title')).toHaveText('Darstellung nicht gespeichert');
  await setFailures(page,{viewSave:false});
  await page.locator('#theme-feedback .retry').click();
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.view.theme)).toBe(theme);
  expect((await state(page)).shows).toHaveLength(1);
  await assertHealthyPage(page,{features,theme,runtimeErrors});
});

test('Startfenster bleibt bei ausstehender Schriftinitialisierung verborgen und zeigt danach die fertige Ansicht einmal',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{options:{fontsLoading:true}}});
  await expect(page.locator('.sandbox')).toHaveCount(fixtureData.responses.inventory.length);
  await assertHidden(page);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='show_main_window'))).toEqual([]);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishFontsLoading());
  const shown=await firstShow(page);
  expect(shown.rows).toHaveLength(fixtureData.responses.inventory.length);
  expect(shown.detailsVisible).toBe(true);
  expect(shown.loading).toBe(false);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

for(const variant of ['missing','timeout']){
  test(`Startfenster erscheint nach fehlgeschlagener Sandbox-Abfrage mit dem Fehler ${variant}`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
      scenario:{loading:true,options:{loading:true,failures:{inventory:variant}}}});
    await assertHidden(page);
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
    const shown=await firstShow(page);
    expect(shown.errors).toContain(variant==='timeout'?'Zeitlimit überschritten':'Aktualisierung fehlgeschlagen');
    expect(shown.loading).toBe(false);
    await expect(page.locator('#inventory-feedback')).toBeVisible();
    await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

test('Startfenster zeigt einen Einstellungsfehler bereits während der ausstehenden Sandbox-Abfrage',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{loading:true,options:{loading:true,failures:{preferences:'read'}}}});
  const shown=await firstShow(page);
  expect(shown.errors).toContain('Einstellungen nicht lesbar');
  expect(shown.loading).toBe(true);
  await expect(page.locator('#preferences-feedback')).toBeVisible();
  await expect(page.locator('.sandbox:visible,.sidebar-group:visible')).toHaveCount(0);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await settle(page);
  expect((await state(page)).shows).toHaveLength(1);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Startfenster wartet auf den Fensterrahmen und wird auch bei dessen Fehler angezeigt',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{options:{windowApplying:true,failures:{windowTheme:true}}}});
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishWindowApplying==='function');
  await assertHidden(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishWindowApplying());
  const shown=await firstShow(page);
  expect(shown.errors).toContain('Fensterrahmen nicht angepasst');
  expect(shown.rows).toHaveLength(fixtureData.responses.inventory.length);
  await expect(page.locator('#window-feedback')).toBeVisible();
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Startfenster zeigt einen Theme-Speicherfehler auch vor Abschluss der Sandbox-Abfrage',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{loading:true,options:{loading:true,noSavedTheme:true,failures:{viewSave:true}}}});
  const shown=await firstShow(page);
  expect(shown.errors).toContain('Darstellung nicht gespeichert');
  expect(shown.theme).toBe(testInfo.project.name);
  await expect(page.locator('#theme-feedback')).toBeVisible();
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Startfenster wird auch nach einer erfolgreichen leeren Sandbox-Abfrage angezeigt',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{loading:true,options:{loading:true,empty:true}}});
  await assertHidden(page);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  const shown=await firstShow(page);
  expect(shown.rows).toEqual([]);
  expect(shown.errors).toEqual([]);
  expect(shown.loading).toBe(false);
  await expect(page.getByRole('heading',{name:'Keine Sandboxes',exact:true})).toBeVisible();
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Startfenster enthält beim Anzeigen bereits das angepasste Layout mit Details unter der Liste',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{viewport:{width:800,height:1100},options:{longNames:true}}});
  const shown=await firstShow(page);
  expect(shown.layout).toContain('details-below');
  expect(shown.detailsVisible).toBe(true);
  expect(shown.rows).toHaveLength(fixtureData.responses.inventory.length);
  expect(shown.fonts).toBe('loaded');
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Startfenster wird erst nach Bestätigung als angezeigt behandelt und erhält keine doppelten Aufrufe',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{options:{windowShowing:true}}});
  await page.waitForFunction(()=>typeof window.__SBX_SCREENSHOTS__.finishWindowShowing==='function');
  await assertHidden(page);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='show_main_window').length)).toBe(1);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishWindowShowing());
  const shown=await firstShow(page);
  expect(shown.rows).toHaveLength(fixtureData.responses.inventory.length);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Fehlgeschlagener Anzeigeaufruf bleibt dem nativen Startcontroller überlassen und wird nicht automatisch wiederholt',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{options:{failures:{showWindow:true}}}});
  await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='show_main_window').length)).toBe(1);
  await assertHidden(page);
  await expect(page.locator('#startup-feedback')).toHaveCount(0);
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHidden(page);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='show_main_window').length)).toBe(1);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});
