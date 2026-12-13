import test from 'node:test';
import assert from 'node:assert/strict';
import {failure,errorDetails,isSbxUnavailable} from '../models/feedback.ts';

test('inventory errors give actionable instructions and keep diagnostics in optional details',()=>{
  const cause='JSON-Abfrage: sbx konnte nicht gestartet werden (Installation/PATH prüfen): os error 2';
  const result=failure('inventory',cause);
  assert.match(result.message,/installiert.*PATH/);
  assert.doesNotMatch(result.message,/os error|JSON-Abfrage/);
  assert.equal(result.details,cause);
  assert.doesNotMatch(result.message,/zuletzt geladenen/);
  assert.doesNotMatch(failure('inventory',cause,{hasData:true}).message,/zuletzt geladenen Daten/);
  assert.match(failure('inventory','Docker ist nicht erreichbar.',{hasData:true}).message,/zuletzt geladenen Daten/);
});

test('missing or unavailable SBX is distinguished from inventory failures',()=>{
  assert.equal(isSbxUnavailable('sbx wurde nicht gefunden (Installation/PATH prüfen).'),true);
  assert.equal(isSbxUnavailable(new Error('sbx konnte nicht gestartet werden: os error 2')),true);
  for(const cause of [undefined,'Docker ist nicht erreichbar.','Zeitlimit für sbx ls erreicht','Ungültiges sbx-JSON']){
    assert.equal(isSbxUnavailable(cause),false);
  }
});

test('a removed sandbox asks the user to refresh instead of checking the terminal',()=>{
  for(const kind of ['terminal','shell']){
    const result=failure(kind,'Sandbox existiert nicht mehr. Bitte aktualisieren.');
    assert.match(result.message,/Aktualisiere die Liste/);
    assert.doesNotMatch(result.message,/unterstütztes Terminal/);
  }
});

test('validation errors need no technical details',()=>{
  const result=failure('group-name');
  assert.match(result.message,/anderen Namen/);
  assert.equal(result.details,undefined);
});

test('native error shapes retain diagnostic information',()=>{
  assert.equal(errorDetails(new Error('Zugriff verweigert')),'Zugriff verweigert');
  assert.equal(errorDetails(' Fehler '),'Fehler');
  assert.equal(errorDetails({code:5}),'{"code":5}');
  assert.equal(errorDetails(null),'');
  const circular={};circular.self=circular;
  assert.doesNotThrow(()=>errorDetails(circular));
});
