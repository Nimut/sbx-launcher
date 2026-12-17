import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext,runInContext} from 'node:vm';
import {fixtureData,fixtureDataForPlatform,installFixtures} from './ui/fixtures.mjs';

function fixtureApi(failures={},fixtures=fixtureData){
  const context=createContext({structuredClone,crypto,fixtures,options:{failures}});
  runInContext('window=globalThis',context);
  runInContext(`(${installFixtures.toString()})({theme:'dark',fixtures,options});`,context);
  return context.__TAURI_INTERNALS__.invoke;
}

test('UI fixtures support the current settings.json interface',async()=>{
  const expected=structuredClone(fixtureData.responses.load_preferences);
  expected.view.theme='dark';
  assert.deepEqual(structuredClone(await fixtureApi()('load_preferences')),expected);
});

test('saving settings and view preferences preserves both changes',async()=>{
  const invoke=fixtureApi();
  const {view}=await invoke('load_preferences');
  const settings=await invoke('create_group',{name:'New group'});
  assert.ok(Object.values(settings.groupNames).includes('New group'));
  await invoke('save_view_preferences',{view:{theme:'light'}});
  assert.deepEqual(structuredClone(await invoke('load_preferences')),{...settings,view:{...view,theme:'light'}});
});

test('UI fixtures reject legacy settings commands',async()=>{
  const invoke=fixtureApi();
  for(const command of ['load_settings','save_settings','save_preferences']){
    await assert.rejects(invoke(command),new RegExp(`Unsupported fixture IPC: ${command}`));
  }
});

test('settings failures use the diagnostics defined for settings.json',async()=>{
  for(const [failures,command,diagnostic] of [
    [{preferences:'invalid'},'load_preferences',fixtureData.errors.load_preferences.invalid],
    [{viewSave:true},'save_view_preferences',fixtureData.errors.save_view_preferences],
    [{save:true},'update_sandbox_entry',fixtureData.errors.organizationWrite],
    [{save:true},'create_group',fixtureData.errors.organizationWrite],
    [{save:true},'delete_group',fixtureData.errors.organizationWrite],
  ]){
    assert.match(diagnostic.message,/settings\.json/);
    await assert.rejects(fixtureApi(failures)(command),error=>{assert.deepEqual(structuredClone(error),diagnostic);return true;});
  }
});

test('inventory fixtures reject with the structured IPC errors for each supported path format',async()=>{
  for(const [platform,path] of Object.entries(fixtureData.variants.sbxPaths)){
    const fixtures=fixtureDataForPlatform(platform);
    for(const [variant,expected] of Object.entries(fixtures.errors.inventory)){
      await assert.rejects(fixtureApi({inventory:variant},fixtures)('inventory'),error=>{
        assert.deepEqual(structuredClone(error),expected);
        if(expected.sbxPath)assert.equal(error.sbxPath,path);
        return true;
      });
    }
  }
});
