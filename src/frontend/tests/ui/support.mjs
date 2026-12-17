import {fixtureDataForPlatform,installFixtures} from './fixtures.mjs';

export async function openApp(page,{url,theme,scenario={},fixturePlatform=scenario.fixturePlatform??'windows'}){
  const runtimeErrors=[];
  page.on('pageerror',error=>runtimeErrors.push(String(error)));
  page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(30000);
  await page.setViewportSize(scenario.viewport??{width:1280,height:1000});
  await page.addInitScript(installFixtures,{theme,fixtures:fixtureDataForPlatform(fixturePlatform),options:scenario.options??{}});
  await page.goto(url,{waitUntil:'networkidle'});
  await page.locator('.app').waitFor();
  if(!scenario.loading)await page.waitForFunction(()=>![...document.querySelectorAll('p.empty')].some(element=>element.textContent.includes('werden geladen')));
  return runtimeErrors;
}

export const setFailures=(page,patch)=>page.evaluate(patch=>Object.assign(window.__SBX_SCREENSHOTS__.failures,patch),patch);
