import test from 'node:test';
import assert from 'node:assert/strict';
import {errorDetails,failure,isSbxUnavailable,isDockerUnavailable,isInventoryTimeout,isInvalidInventoryResponse} from '../models/feedback.ts';
import {fixtureData} from './ui/fixtures.mjs';

test('inventory error codes take precedence over diagnostic wording',()=>{
  const diagnostic=fixtureData.errors.inventory.codeOverridesMessage;
  assert.equal(isInventoryTimeout(diagnostic),true);
  assert.equal(isSbxUnavailable(diagnostic),false);
  assert.equal(failure('inventory',diagnostic).title,'Zeitlimit überschritten');
  assert.equal(errorDetails(diagnostic),diagnostic.message);
});
test('inventory codes remain actionable without diagnostic text',()=>{
  const diagnostic=fixtureData.errors.inventory.missingWithoutDetails;
  assert.equal(isSbxUnavailable(diagnostic),true);
  assert.equal(isDockerUnavailable(diagnostic),false);
  assert.equal(isInventoryTimeout(diagnostic),false);
  assert.equal(isInvalidInventoryResponse(diagnostic),false);
  const result=failure('inventory',diagnostic);
  assert.match(result.message,/installiert.*PATH/);
  assert.equal(result.details,undefined);
});
