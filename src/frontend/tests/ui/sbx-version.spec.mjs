import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {inspectFeatures,openApp,setFailures} from './support.mjs';
import {assertHealthyPage,assertSbxVersionFailure} from './assertions.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const features=await inspectFeatures(root);

for(const [button,variant] of [['Öffnen','versionUnsupported'],['Linux-Shell','versionUnknown']]){
  test(`SBX-Version beim Start über ${button} (${variant}) zeigt den zentralen Fehler und verhindert weitere Starts`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
    await setFailures(page,{launch:variant,inventory:variant});
    await page.getByRole('button',{name:button,exact:true}).click();
    await assertSbxVersionFailure(page,variant);
    await expect(page.locator('#action-feedback')).toHaveCount(0);
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='launch_sandbox').length)).toBe(1);
    await page.locator('#inventory-feedback .retry').click();
    await assertSbxVersionFailure(page,variant);
    await setFailures(page,{launch:false,inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.getByRole('button',{name:button,exact:true})).toBeEnabled();
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

for(const variant of ['versionUnsupported','versionUnknown']){
  test(`SBX-Version beim Start (${variant}) zeigt das Fenster mit verständlichem Fehler und wird erneut geprüft`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
      scenario:{options:{failures:{inventory:variant}}}});
    await assertSbxVersionFailure(page,variant);
    const title=variant==='versionUnsupported'?'SBX-Version nicht unterstützt':'SBX-Version nicht ermittelt';
    await expect.poll(()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.windowShows[0]?.errors)).toContain(title);
    await expect(page.locator('.sandbox')).toHaveCount(0);
    await page.locator('#inventory-feedback .retry').click();
    await assertSbxVersionFailure(page,variant);
    await setFailures(page,{inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('.sandbox').first()).toBeVisible();
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.windowShows.length)).toBe(1);
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });

  test(`Gemeldeter SBX-Versionsfehler (${variant}) blendet Daten aus und erhält Gruppen und Eingaben`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
    await page.getByRole('button',{name:'Web',exact:true}).click();
    await page.locator('.sandbox').filter({hasText:'web-portal'}).click();
    const note=page.locator('.editor textarea');
    const draft='Notiz vor dem Versionsfehler';
    await note.fill(draft);
    const before=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings);
    await setFailures(page,{inventory:variant});
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await assertSbxVersionFailure(page,variant);
    await expect(note).toHaveValue(draft);
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(command=>command==='launch_sandbox'))).toEqual([]);
    await setFailures(page,{inventory:null});
    await page.locator('#inventory-feedback .retry').click();
    await expect(page.locator('#inventory-feedback')).toHaveCount(0);
    await expect(page.locator('.main h1')).toHaveText('Web');
    await expect(page.locator('.sandbox.selected')).toContainText('web-portal');
    await expect(note).toHaveValue(draft);
    await expect(note).toBeEditable();
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.settings)).toEqual(before);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}
