import {test,expect} from '@playwright/test';
import {openApp,setFailures} from './support.mjs';
import {assertDataSuspended,assertDataUnavailable,assertHealthyPage} from './assertions.mjs';
import appConfig from '../../../app-config.json' with {type:'json'};

const status=page=>page.locator('#inventory-feedback');
const retry=page=>status(page).getByRole('button',{name:'Erneut prüfen'});
const calls=page=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(c=>c==='inventory'||c==='launch_sandbox'));

test('macOS zeigt bei gestopptem Dienst erst nach erfolgreicher Prüfung Daten an',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,fixturePlatform:'macos',
    scenario:{options:{failures:{inventory:'sbxStopped'}}}});
  await assertDataUnavailable(page);
  await expect(status(page)).toContainText('SBX-Dienst nicht gestartet');
  await expect(status(page)).toContainText('außerhalb des Launchers');
  await setFailures(page,{inventory:'sbxStatusUnknown'});
  await retry(page).click();
  await expect(status(page)).toContainText('SBX-Dienst nicht überprüfbar');
  await assertDataUnavailable(page);
  await setFailures(page,{inventory:null});
  await retry(page).click();
  await expect(status(page)).toHaveCount(0);
  await expect(page.locator('.sandbox').first()).toBeVisible();
  await assertHealthyPage(page,{theme,runtimeErrors});
});

for(const action of ['Öffnen','Linux-Shell']){
  test(`macOS sperrt bei Dienstausfall während „${action}“ die Daten und wiederholt nur die Prüfung`,async({page,baseURL},testInfo)=>{
    await page.clock.install();
    const theme=testInfo.project.name;
    const runtimeErrors=await openApp(page,{url:baseURL,theme,fixturePlatform:'macos'});
    const note=page.getByRole('textbox',{name:'Notizen',exact:true});
    await note.fill('Entwurf');
    await setFailures(page,{launch:'sbxStopped'});
    await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
    await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
    await expect.poll(()=>calls(page)).toEqual(['inventory','inventory']);
    await page.getByRole('button',{name:action,exact:true}).click();
    await expect(status(page)).toContainText('SBX-Dienst nicht gestartet');
    await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
    await expect(retry(page)).toBeEnabled();
    await assertDataSuspended(page);
    await expect(page.locator('footer [role="status"]')).toHaveText('SBX-Dienst nicht gestartet');
    await page.clock.fastForward(2*appConfig.sbx.refreshIntervalMs);
    expect(await calls(page)).toEqual(['inventory','inventory','launch_sandbox']);
    await retry(page).click();
    await expect(status(page)).toHaveCount(0);
    await expect(note).toBeEditable();
    await expect(note).toHaveValue('Entwurf');
    expect(await calls(page)).toEqual(['inventory','inventory','launch_sandbox','inventory']);
    await assertHealthyPage(page,{theme,runtimeErrors});
  });
}
