import {test,expect} from '@playwright/test';
import {openApp,setFailures} from './support.mjs';
import {assertHealthyPage,assertSbxVersionFailure} from './assertions.mjs';

for(const variant of ['versionUnsupported','versionUnknown']){
  test(`SBX-Version beim Start (${variant}) zeigt das Fenster mit verständlichem Fehler und wird erneut geprüft`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,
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
    await assertHealthyPage(page,{theme:testInfo.project.name,runtimeErrors});
  });
}
