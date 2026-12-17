import {test,expect} from '@playwright/test';
import {openApp,setFailures} from './support.mjs';
import {assertHealthyPage} from './assertions.mjs';
import appConfig from '../../../app-config.json' with {type:'json'};

const {refreshIntervalMs}=appConfig.sbx;
const inventoryCalls=page=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(call=>call==='inventory').length);

for(const atStartup of [true,false]){
  test(`Listenfehler ${atStartup?'beim Start':'nach geladenen Daten'} wartet auf manuelle Wiederholung und setzt danach die Aktualisierung fort`,async({page,baseURL},testInfo)=>{
    await page.clock.install();
    const scenario=atStartup?{options:{failures:{inventory:'timeout'}}}:{};
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,scenario});
    const refresh=page.getByRole('button',{name:'Aktualisieren',exact:true});
    const feedback=page.locator('#inventory-feedback');
    if(!atStartup){
      await expect.poll(()=>inventoryCalls(page)).toBe(1);
      await page.clock.fastForward(refreshIntervalMs);
      await expect.poll(()=>inventoryCalls(page)).toBe(2);
      await setFailures(page,{inventory:'timeout'});
      await refresh.click();
    }
    await expect(feedback).toBeVisible();
    let calls=await inventoryCalls(page);
    await page.clock.fastForward(3*refreshIntervalMs);
    expect(await inventoryCalls(page)).toBe(calls);
    const retry=atStartup?feedback.locator('.retry'):refresh;
    await retry.click();
    await expect(feedback).toBeVisible();
    await expect.poll(()=>inventoryCalls(page)).toBe(++calls);
    await setFailures(page,{inventory:null});
    await page.clock.fastForward(2*refreshIntervalMs);
    expect(await inventoryCalls(page)).toBe(calls);
    await expect(feedback).toBeVisible();
    await retry.click();
    await expect(feedback).toHaveCount(0);
    await expect.poll(()=>inventoryCalls(page)).toBe(++calls);
    await page.clock.fastForward(refreshIntervalMs);
    await expect.poll(()=>inventoryCalls(page)).toBe(calls+1);
    await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}

test('Während einer laufenden Abfrage starten Klicks und Timer keine weitere Aktualisierung',async({page,baseURL},testInfo)=>{
  await page.clock.install();
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name});
  const refresh=page.getByRole('button',{name:'Aktualisieren',exact:true});
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
  await refresh.click();
  await expect.poll(()=>inventoryCalls(page)).toBe(2);
  await refresh.click();
  await page.clock.fastForward(refreshIntervalMs);
  expect(await inventoryCalls(page)).toBe(2);
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await expect(page.locator('footer .feedback-success-icon')).toBeVisible();
  await page.clock.fastForward(refreshIntervalMs);
  await expect.poll(()=>inventoryCalls(page)).toBe(3);
  await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
});
