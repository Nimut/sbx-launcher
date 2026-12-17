import {test,expect} from '@playwright/test';
import {fixtureData,installFixtures} from './fixtures.mjs';

async function openInventory(page,theme,options){
  await page.addInitScript(installFixtures,{theme,fixtures:fixtureData,options});
  await page.goto('/tests/ui/inventory-hook.html');
  await page.waitForFunction(()=>window.inventory&&window.__SBX_SCREENSHOTS__.calls.length===1);
}

for(const failed of [false,true]){
  test(`Nach einer Änderung folgt auch auf eine ${failed?'fehlgeschlagene':'erfolgreiche'} laufende Abfrage ein neuer Bestand`,async({page},testInfo)=>{
    await openInventory(page,testInfo.project.name,{loading:true,failures:failed?{inventory:'timeout'}:{}});
    const calls=await page.evaluate(()=>{
      const state=window.__SBX_SCREENSHOTS__;
      state.inventory=[];
      window.result=window.inventory.refreshAfterChange();
      return state.calls;
    });
    expect(calls).toEqual(['inventory']);

    // Release the old response, but hold the next request until its own data is ready.
    await page.evaluate(()=>{
      const state=window.__SBX_SCREENSHOTS__;
      state.finishLoading();
      state.loading=true;
    });
    await page.waitForFunction(()=>window.__SBX_SCREENSHOTS__.calls.length===2);
    const result=await page.evaluate(items=>{
      const state=window.__SBX_SCREENSHOTS__;
      state.inventory=items;
      state.failures.inventory=null;
      state.finishLoading();
      return window.result;
    },fixtureData.responses.inventory);
    expect(result).toEqual(fixtureData.responses.inventory);
    await expect.poll(()=>page.evaluate(()=>window.inventory.items)).toEqual(result);
    expect(await page.evaluate(()=>window.inventory.error)).toBeNull();
    expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls)).toEqual(['inventory','inventory']);
  });
}

test('Eine fehlgeschlagene Folgeabfrage liefert keinen veralteten Bestand und lässt sich manuell wiederholen',async({page},testInfo)=>{
  await openInventory(page,testInfo.project.name,{});
  await page.waitForFunction(()=>window.inventory.updatedAt!==null);
  const result=await page.evaluate(()=>{
    window.__SBX_SCREENSHOTS__.failures.inventory='timeout';
    return window.inventory.refreshAfterChange();
  });
  expect(result).toBeUndefined();
  await page.waitForFunction(()=>window.inventory.error?.code==='COMMAND_TIMEOUT');
  expect(await page.evaluate(()=>window.inventory.items)).toEqual(fixtureData.responses.inventory);
  await page.evaluate(()=>{
    const state=window.__SBX_SCREENSHOTS__;
    state.failures.inventory=null;
    state.inventory=[];
    window.inventory.refresh();
  });
  await page.waitForFunction(()=>!window.inventory.error&&window.inventory.items.length===0);
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls)).toEqual(['inventory','inventory','inventory']);
});
