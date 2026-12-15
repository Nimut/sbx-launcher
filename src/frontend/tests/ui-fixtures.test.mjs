import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createContext,runInContext} from 'node:vm';
import {fixtureData,fixtureDataForPlatform,installFixtures} from './ui/fixtures.mjs';
import {inspectFeatures} from './ui/support.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));

function fixtureApi(failures={},fixtures=fixtureData){
  const context=createContext({structuredClone,fixtures,options:{failures}});
  runInContext('window=globalThis',context);
  runInContext(`(${installFixtures.toString()})({theme:'dark',features:{nestedGroups:true,typedInventoryErrors:true,errorCodes:true},fixtures,options});`,context);
  return context.__TAURI_INTERNALS__.invoke;
}

test('UI fixtures support the current settings.json interface',async()=>{
  const features=await inspectFeatures(root);
  assert.equal(features.unifiedPreferences,true);
  assert.equal(features.typedInventoryErrors,true);
  const expected=structuredClone(fixtureData.responses.load_preferences);
  expected.view.theme='dark';
  assert.deepEqual(structuredClone(await fixtureApi()('load_preferences')),expected);
});

test('unsupported settings interfaces fail before inspecting or opening the app',async context=>{
  const directory=await mkdtemp(join(tmpdir(),'sbx-settings-contract-'));
  context.after(()=>rm(directory,{recursive:true,force:true}));
  const serviceDirectory=join(directory,'src/frontend/services');
  await mkdir(serviceDirectory,{recursive:true});
  for(const source of [
    "export const loadSettings=()=>invoke('load_settings'); export const saveSettings=()=>invoke('save_settings');",
    "export const loadPreferences=()=>invoke('load_preferences'); export const savePreferences=()=>invoke('save_preferences');",
  ]){
    await writeFile(join(serviceDirectory,'sbxApi.ts'),source);
    await assert.rejects(inspectFeatures(directory),/Quellstand.*nicht unterstützt.*settings\.json/);
  }
});

test('UI fixtures reject legacy settings commands',async()=>{
  const invoke=fixtureApi();
  for(const command of ['load_settings','save_settings']){
    await assert.rejects(invoke(command),new RegExp(`Unsupported fixture IPC: ${command}`));
  }
});

test('settings failures use the diagnostics defined for settings.json',async()=>{
  for(const [failures,command,diagnostic] of [
    [{preferences:'invalid'},'load_preferences',fixtureData.errors.load_preferences.invalid],
    [{viewSave:true},'save_view_preferences',fixtureData.errors.save_view_preferences],
    [{save:true},'save_preferences',fixtureData.errors.save_preferences],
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
