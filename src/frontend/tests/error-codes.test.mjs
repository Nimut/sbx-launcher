import test from 'node:test';
import assert from 'node:assert/strict';
import {appError,errorCode,errorCodes} from '../models/errors.ts';
import {failure,isInvalidPreferences,isPreferencesReadError,isSbxUnavailable,isDockerUnavailable,isInventoryTimeout,isInvalidInventoryResponse} from '../models/feedback.ts';
import {fixtureData,fixtureDataForPlatform} from './ui/fixtures.mjs';

test('error classification depends exclusively on the code, including empty and misleading diagnostics',()=>{
  const checks={SBX_UNAVAILABLE:isSbxUnavailable,DOCKER_UNAVAILABLE:isDockerUnavailable,
    COMMAND_TIMEOUT:isInventoryTimeout,INVALID_RESPONSE:isInvalidInventoryResponse,
    PREFERENCES_INVALID:isInvalidPreferences,PREFERENCES_READ:isPreferencesReadError};
  for(const code of errorCodes){
    for(const message of fixtureData.variants.errorDiagnostics){
      const cause={code,message};
      assert.equal(appError(cause).code,code);
      for(const [expected,check] of Object.entries(checks)){
        assert.equal(check(cause),code===expected||(expected==='PREFERENCES_READ'&&code==='DATA_DIRECTORY_UNAVAILABLE'));
      }
    }
  }
});

test('diagnostic strings and unknown codes never identify a specific failure',()=>{
  for(const cause of fixtureData.variants.errorDiagnostics){
    assert.equal(errorCode(cause),undefined);
    assert.equal(isPreferencesReadError(cause),false);
    assert.equal(isInvalidPreferences(cause),false);
    assert.equal(isSbxUnavailable(cause),false);
    assert.equal(failure('terminal',cause).id,'terminal');
    assert.equal(appError(cause,'CLIPBOARD_WRITE_FAILED').code,'CLIPBOARD_WRITE_FAILED');
  }
  assert.equal(appError({code:'FUTURE_ERROR',message:'Sandbox existiert nicht mehr.'}).code,'INTERNAL');
});

test('feedback keeps storage error codes after converting diagnostics into optional details',()=>{
  for(const kind of ['columns','theme','organization','group-create','group-delete']){
    const feedback=failure(kind,fixtureData.errors.load_preferences.codeOverridesMessage);
    assert.equal(feedback.code,'PREFERENCES_READ');
    assert.equal(isPreferencesReadError(feedback),true);
    assert.equal(isInvalidPreferences(feedback),false);
  }
  for(const kind of ['terminal','shell']){
    const feedback=failure(kind,fixtureData.errors.launch_sandbox.removedWithoutDetails);
    assert.equal(feedback.code,'SANDBOX_MISSING');
    assert.equal(feedback.id,'sandbox-missing');
    assert.equal(feedback.details,undefined);
  }
});

test('SBX paths survive error normalization and feedback independently of diagnostics',()=>{
  for(const [platform,path] of Object.entries(fixtureData.variants.sbxPaths)){
    const fixtures=fixtureDataForPlatform(platform);
    for(const [kind,cause] of [['inventory',fixtures.errors.inventory.timeout],
      ['inventory',fixtures.errors.inventory.versionUnsupported],['terminal',fixtures.errors.launch_sandbox.unavailable]]){
      for(const message of fixtures.variants.errorDiagnostics){
        const normalized=appError({...cause,message});
        assert.equal(normalized.code,cause.code);
        assert.equal(normalized.sbxPath,path);
        const feedback=failure(kind,normalized);
        assert.equal(feedback.code,cause.code);
        assert.equal(feedback.sbxPath,path);
      }
    }
  }
});

test('missing or malformed SBX path metadata produces no path row',()=>{
  for(const sbxPath of [undefined,null,42,{},'', '   ']){
    const error=appError({code:'COMMAND_TIMEOUT',sbxPath});
    assert.equal(error.sbxPath,undefined);
    assert.equal(failure('inventory',error).sbxPath,undefined);
  }
  assert.equal(failure('theme',fixtureData.errors.save_view_preferences).sbxPath,undefined);
});
