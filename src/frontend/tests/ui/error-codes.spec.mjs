import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {inspectFeatures,openApp,setFailures} from './support.mjs';
import {assertHealthyPage} from './assertions.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const features=await inspectFeatures(root);

test('Lesefehler ohne Diagnose bleibt beim Weiterreichen aus dem Theme-Speichern erhalten',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
  await setFailures(page,{preferences:'readWithoutDetails'});
  await page.getByRole('button',{name:'Dunkle Ansicht',exact:true}).click();
  await expect(page.locator('#preferences-feedback .feedback-title')).toHaveText('Einstellungen nicht lesbar');
  await expect(page.locator('#preferences-feedback details')).toHaveCount(0);
  await expect(page.locator('#theme-feedback')).toHaveCount(0);
  await expect(page.locator('.list')).toHaveJSProperty('inert',true);
  await expect(page.locator('footer .feedback-error-icon')).toBeVisible();
  await assertHealthyPage(page,{features,theme:testInfo.project.name==='dark'?'light':'dark',runtimeErrors});
});

test('Einstellungsfehler verwendet beim Speichern den Code trotz widersprüchlichem Diagnosetext und erhält Eingaben',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
  const draft='Noch nicht gespeicherte Notiz';
  await page.getByRole('textbox',{name:'Notizen',exact:true}).fill(draft);
  await setFailures(page,{preferences:'codeOverridesMessage'});
  await page.locator('.editor').getByRole('button',{name:'Speichern',exact:true}).click();
  await expect(page.locator('#preferences-feedback .feedback-title')).toHaveText('Einstellungen nicht lesbar');
  await expect(page.getByRole('button',{name:'Einstellungen neu erstellen',exact:true})).toHaveCount(0);
  await expect(page.locator('.list')).toHaveJSProperty('inert',true);
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
  await setFailures(page,{preferences:null});
  await page.locator('#preferences-feedback .retry').click();
  await expect(page.locator('#preferences-feedback')).toHaveCount(0);
  await expect(page.locator('.list')).toHaveJSProperty('inert',false);
  await expect(page.getByRole('textbox',{name:'Notizen',exact:true})).toHaveValue(draft);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});

test('Entfernte Sandbox wird beim Terminalstart ohne Diagnosetext erkannt und nach Aktualisierung freigegeben',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{options:{failures:{launch:'removedWithoutDetails'}}}});
  await page.getByRole('button',{name:'Öffnen',exact:true}).click();
  const feedback=page.locator('.feedback').filter({hasText:'Sandbox nicht mehr verfügbar'});
  await expect(feedback).toBeVisible();
  await expect(feedback.locator('details')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeDisabled();
  await setFailures(page,{launch:false});
  await feedback.getByRole('button',{name:'Liste aktualisieren',exact:true}).click();
  await expect(feedback).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Öffnen',exact:true})).toBeEnabled();
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});
