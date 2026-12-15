import test from 'node:test';
import assert from 'node:assert/strict';
import compatibility from '../../sbx-compatibility.json' with {type:'json'};
import {failure,isSbxVersionUnsupported,isSbxVersionUnknown} from '../models/feedback.ts';
import {fixtureData} from './ui/fixtures.mjs';

test('unsupported and unknown SBX versions produce actionable feedback independently of diagnostics',()=>{
  for(const [code,check,title] of [['SBX_VERSION_UNSUPPORTED',isSbxVersionUnsupported,'SBX-Version nicht unterstützt'],
    ['SBX_VERSION_UNKNOWN',isSbxVersionUnknown,'SBX-Version nicht ermittelt']]){
    for(const message of fixtureData.variants.errorDiagnostics){
      const cause={code,message};
      assert.equal(check(cause),true);
      const feedback=failure('inventory',cause,{hasData:true});
      assert.equal(feedback.code,code);
      assert.equal(feedback.title,title);
      assert.ok(feedback.message.includes(`SBX ${compatibility.minimumVersion} oder neuer`));
      assert.doesNotMatch(feedback.message,/zuletzt geladenen Daten/);
    }
  }
});
