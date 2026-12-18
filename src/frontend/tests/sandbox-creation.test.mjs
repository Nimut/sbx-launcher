import {test} from 'node:test';
import assert from 'node:assert/strict';
import appConfig from '../../app-config.json' with {type:'json'};
import {createdSandbox,suggestedDisplayName} from '../models/sandboxCreation.ts';

test('Display names preserve the original directory name on Windows and Unix',()=>{
  assert.equal(suggestedDisplayName('codex','D:\\Projekte\\SBX.Büro & Straße.test\\'),'codex-SBX.Büro & Straße.test');
  assert.equal(suggestedDisplayName('codex','/home/test/.my_project/'),'codex-.my_project');
  assert.equal(suggestedDisplayName('codex','D:\\'),'');
  assert.equal(suggestedDisplayName('codex','/'),'');
  assert.equal(suggestedDisplayName('','/Mein.Projekt'),'');
  assert.equal(suggestedDisplayName('codex','/Mein.Projekt'),'codex-Mein.Projekt');
});

test('Suggested labels respect the display name limit without splitting a surrogate pair',()=>{
  const text='界'.repeat(appConfig.inputLimits.displayName-'codex-'.length-1);
  assert.equal(suggestedDisplayName('codex','/'+text+'XY'),'codex-'+text+'X');
  assert.equal(suggestedDisplayName('codex','/'+text+'🌱'),'codex-'+text);
});

test('Only a single new sandbox for the requested agent can receive the label',()=>{
  const old={agent:'codex',name:'existing'};
  const other={agent:'shell',name:'other'};
  const created={agent:'codex',name:'chosen-by-sbx'};
  assert.equal(createdSandbox([old],[{...old},other,created],'codex'),created);
  assert.equal(createdSandbox([old],[old,other],'codex'),undefined);
  assert.equal(createdSandbox([old],[old,created,{...created,name:'parallel'}],'codex'),undefined);
});
