import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryAvailability} from '../models/inventoryAvailability.ts';

const loaded={inventoryLoaded:true,preferencesLoaded:true,inventoryError:null,preferencesError:null};
const inventoryError={code:'DOCKER_UNAVAILABLE'};
const preferencesError={code:'PREFERENCES_READ'};

for(const [name,state,expected] of [
  ['first query pending without an error',{inventoryLoaded:false},'available'],
  ['successful query',{},'available'],
  ['SBX missing at startup',{inventoryLoaded:false,inventoryError:{code:'SBX_UNAVAILABLE'}},'unavailable'],
  ['Docker unavailable after loading',{inventoryError},'suspended'],
  ['preferences unreadable at startup',{preferencesLoaded:false,preferencesError},'unavailable'],
  ['preferences unreadable after loading',{preferencesError},'suspended'],
  ['both queries failed after loading',{inventoryError,preferencesError},'suspended'],
  ['no inventory to show despite cached preferences',{inventoryLoaded:false,inventoryError,preferencesError},'unavailable'],
  ['no readable preferences despite cached inventory',{preferencesLoaded:false,inventoryError,preferencesError},'unavailable'],
  ['invalid settings only block editing',{preferencesLoaded:false,preferencesError:{code:'PREFERENCES_INVALID'}},'available'],
]){
  test(`inventory availability: ${name}`,()=>{
    assert.equal(inventoryAvailability({...loaded,...state}),expected);
  });
}
