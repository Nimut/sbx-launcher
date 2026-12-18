import {test,expect} from '@playwright/test';
import {openApp,setFailures} from './support.mjs';
import {assertHealthyPage} from './assertions.mjs';

const version=page=>page.getByRole('button',{name:/^v\d+\.\d+\.\d+/});
const about=page=>page.getByRole('dialog',{name:'Über SBX Launcher'});

test('Versionsdialog zeigt Systemdaten und kopiert sie ohne lokale Pfade',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme});
  const calls=()=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls);
  const initial=await calls();
  expect(initial).not.toContain('system_info');
  expect(initial).not.toContain('third_party_licenses');
  await version(page).click();
  const dialog=about(page);
  await expect(dialog).toContainText('Windows NT 10.0');
  await expect(dialog).toContainText('0.48.0');
  expect((await calls()).slice(initial.length).sort()).toEqual(['system_info','third_party_licenses']);
  await dialog.getByText('Lokale Pfade').click();
  await expect(dialog.getByText(/settings\.json/)).toBeVisible();
  await setFailures(page,{clipboard:true});
  await dialog.getByRole('button',{name:'Kopieren'}).click();
  await expect(dialog.getByRole('alert')).toHaveText('Kopieren fehlgeschlagen.');
  await setFailures(page,{clipboard:false});
  await dialog.getByRole('button',{name:'Erneut kopieren'}).click();
  await expect(dialog.getByRole('button',{name:'Kopiert'})).toBeVisible();
  const text=await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.at(-1).args.text);
  expect(text).toContain(await page.locator('.version-button').textContent());
  expect(text).toContain('SBX CLI: 0.48.0');
  expect(text).not.toMatch(/Jörg|settings\.json|sbx\.exe|Kundenportal/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(version(page)).toBeFocused();
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Lizenzen lassen sich auch bei fehlendem SBX durchsuchen und lesen',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{
    viewport:{width:800,height:520},options:{failures:{inventory:'missing'}}}});
  await version(page).click();
  const dialog=about(page);
  await expect(dialog).toContainText('SBX_UNAVAILABLE');
  await expect(dialog).toContainText('Nicht ermittelt');
  await expect(dialog.locator('li strong')).toHaveText(['clipboard-win','dpi','lucide-react','option-ext','react']);
  const search=dialog.getByRole('searchbox');
  await search.fill('19.0.0');
  await expect(dialog.locator('li strong')).toHaveText(['react']);
  await search.fill('aPaChE');
  await dialog.getByRole('button',{name:/dpi/}).click();
  await expect(dialog.locator('pre')).toHaveText(['Apache fixture text','MIT fixture text']);
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await search.fill('MPL-2.0');
  await dialog.getByRole('button',{name:/option-ext/}).click();
  await expect(dialog.locator('.license-text')).toContainText('Quellcode unter MPL-2.0 · https://crates.io/api/v1/crates/option-ext/0.2.0/download');
  await search.fill('clipboard-win');
  await dialog.getByRole('button',{name:/clipboard-win/}).click();
  await expect(dialog.locator('.license-text')).toContainText('https://crates.io/crates/clipboard-win/5.5.0');
  await expect(dialog.locator('pre')).toHaveCount(0);
  await search.fill('unbekannt');
  await expect(dialog.getByRole('status')).toHaveText('Keine passenden Lizenzen gefunden.');
  await search.fill('Lucide');
  await expect(dialog.locator('li strong')).toHaveText(['lucide-react']);
  await dialog.getByRole('button',{name:'Schließen'}).click();
  await expect(dialog).toHaveCount(0);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Systeminformationen und Lizenzen bleiben unabhängig voneinander verfügbar',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme});
  await setFailures(page,{system_info:true});
  await version(page).click();
  const dialog=about(page);
  await expect(dialog).toContainText('Systeminformationen konnten nicht geladen werden.');
  await expect(dialog.locator('li')).toHaveCount(5);
  await dialog.getByRole('button',{name:'Schließen'}).click();
  await expect(dialog).toHaveCount(0);
  await setFailures(page,{system_info:false,third_party_licenses:true});
  await version(page).click();
  await expect(dialog).toContainText('Lizenzen konnten nicht geladen werden.');
  await expect(dialog).toContainText('Windows NT 10.0');
  await assertHealthyPage(page,{theme,runtimeErrors});
});
