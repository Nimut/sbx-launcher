import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {fixtureData} from './fixtures.mjs';
import {inspectFeatures,openApp,setFailures} from './support.mjs';
import {assertHealthyPage} from './assertions.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const features=await inspectFeatures(root);
const inventoryCases=[
  ...Object.keys(fixtureData.variants.sbxPaths).map(platform=>({platform,variant:'timeout'})),
  ...['versionUnsupported','timeoutWithoutDetails'].map(variant=>({platform:'windows',variant})),
];

async function assertPath(feedback,path){
  const row=feedback.locator('.feedback-sbx-path');
  await expect(row).toBeVisible();
  await expect(row).toContainText('SBX:');
  await expect(row.locator('code')).toHaveText(path);
  const position=await feedback.evaluate(element=>{
    const row=element.querySelector('.feedback-sbx-path');
    const next=element.querySelector('summary,.feedback-actions');
    return {message:element.querySelector('.feedback-message').getBoundingClientRect().bottom,
      top:row.getBoundingClientRect().top,bottom:row.getBoundingClientRect().bottom,
      next:next.getBoundingClientRect().top,scroll:row.scrollWidth,width:row.clientWidth,
      lineHeight:parseFloat(getComputedStyle(row).lineHeight)};
  });
  expect(position.top).toBeGreaterThanOrEqual(position.message);
  expect(position.bottom).toBeLessThanOrEqual(position.next);
  expect(position.scroll).toBeLessThanOrEqual(position.width+1);
  expect(position.bottom-position.top).toBeGreaterThan(position.lineHeight);
}

for(const {platform,variant} of inventoryCases){
  test(`SBX-Pfad (${platform}) beim Abfragefehler ${variant} steht sichtbar über den technischen Details und bricht bei wenig Platz um`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
      fixturePlatform:platform,
      scenario:{viewport:{width:800,height:900},options:{failures:{inventory:variant}}}});
    const feedback=page.locator('#inventory-feedback');
    await assertPath(feedback,fixtureData.variants.sbxPaths[platform]);
    await expect(feedback.locator('details')).toHaveCount(variant==='timeoutWithoutDetails'?0:1);
    await setFailures(page,{inventory:null});
    await feedback.locator('.retry').click();
    await expect(feedback).toHaveCount(0);
    await expect(page.locator('.feedback-sbx-path')).toHaveCount(0);
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

for(const button of ['Öffnen','Linux-Shell']){
  test(`SBX-Pfad beim Terminalfehler über ${button} bleibt vom angezeigten Kopierbefehl getrennt`,async({page,baseURL},testInfo)=>{
    const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features});
    const commands=await page.locator('.command input').evaluateAll(inputs=>inputs.map(input=>input.value));
    await setFailures(page,{launch:true});
    await page.getByRole('button',{name:button,exact:true}).click();
    await assertPath(page.locator('#action-feedback'),fixtureData.errors.launch_sandbox.unavailable.sbxPath);
    expect(await page.locator('.command input').evaluateAll(inputs=>inputs.map(input=>input.value))).toEqual(commands);
    await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
  });
}

test('SBX ohne ermittelten Pfad zeigt keine Pfadzeile',async({page,baseURL},testInfo)=>{
  const runtimeErrors=await openApp(page,{url:baseURL,theme:testInfo.project.name,features,
    scenario:{options:{failures:{inventory:'missing'}}}});
  await expect(page.locator('#inventory-feedback')).toBeVisible();
  await expect(page.locator('.feedback-sbx-path')).toHaveCount(0);
  await assertHealthyPage(page,{features,theme:testInfo.project.name,runtimeErrors});
});
