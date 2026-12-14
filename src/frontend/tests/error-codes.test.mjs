import test from 'node:test';
import assert from 'node:assert/strict';
import {appError,errorCode,errorCodes} from '../models/errors.ts';
import {failure,isInvalidPreferences,isPreferencesReadError,isSbxUnavailable,isDockerUnavailable,isInventoryTimeout,isInvalidInventoryResponse} from '../models/feedback.ts';
import {fixtureData} from './ui/fixtures.mjs';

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
