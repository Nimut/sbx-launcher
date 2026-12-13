import test from 'node:test';
import assert from 'node:assert/strict';
import {failure,errorDetails,isSbxUnavailable,isDockerUnavailable,isInventoryTimeout,isInvalidInventoryResponse,isInvalidPreferences,isPreferencesReadError} from '../models/feedback.ts';
import {fixtureData} from './ui/fixtures.mjs';

test('inventory errors give actionable instructions and keep diagnostics in optional details',()=>{
  const cause='JSON-Abfrage: sbx konnte nicht gestartet werden (Installation/PATH prüfen): os error 2';
  const result=failure('inventory',cause);
  assert.match(result.message,/installiert.*PATH/);
  assert.doesNotMatch(result.message,/os error|JSON-Abfrage/);
  assert.equal(result.details,cause);
  assert.doesNotMatch(result.message,/zuletzt geladenen/);
  assert.doesNotMatch(failure('inventory',cause,{hasData:true}).message,/zuletzt geladenen Daten/);
});

test('missing or unavailable SBX is distinguished from inventory failures',()=>{
  assert.equal(isSbxUnavailable('sbx wurde nicht gefunden (Installation/PATH prüfen).'),true);
  assert.equal(isSbxUnavailable(new Error('sbx konnte nicht gestartet werden: os error 2')),true);
  for(const cause of [undefined,'Docker ist nicht erreichbar.','Zeitlimit für sbx ls erreicht','Ungültiges sbx-JSON']){
    assert.equal(isSbxUnavailable(cause),false);
  }
});

test('Docker connection failures show recovery guidance and preserve technical details',()=>{
  for(const variant of ['daemon','daemonConnection','daemonStopped']){
    const cause=fixtureData.errors.inventory[variant];
    assert.equal(isDockerUnavailable(cause),true);
    const result=failure('inventory',cause,{hasData:true});
    assert.equal(result.title,'Docker nicht erreichbar');
    assert.equal(result.message,'Prüfe, ob Docker läuft und die Verbindung verfügbar ist. Versuche es anschließend erneut.');
    assert.equal(result.details,cause);
  }
  for(const variant of ['missing','timeout','invalid']){
    assert.equal(isDockerUnavailable(fixtureData.errors.inventory[variant]),false);
  }
});

test('inventory timeouts are identified before and after a successful query',()=>{
  for(const variant of ['timeout','timeoutEnglish']){
    const cause=fixtureData.errors.inventory[variant];
    assert.equal(isInventoryTimeout(cause),true);
    for(const hasData of [false,true]){
      const result=failure('inventory',cause,{hasData});
      assert.equal(result.title,'Zeitlimit überschritten');
      assert.equal(result.message,'Die Sandbox-Abfrage hat zu lange gedauert. Prüfe, ob SBX erreichbar ist. Versuche es anschließend erneut.');
      assert.equal(result.details,cause);
    }
  }
  for(const variant of ['missing','daemon','invalid']){
    assert.equal(isInventoryTimeout(fixtureData.errors.inventory[variant]),false);
  }
});

test('invalid inventory responses explain recovery and preserve both query diagnostics',()=>{
  for(const variant of ['invalid','invalidFormat','invalidName']){
    const cause=fixtureData.errors.inventory[variant];
    assert.equal(isInvalidInventoryResponse(cause),true);
    for(const diagnostic of cause.split('\n'))assert.equal(isInvalidInventoryResponse(new Error(diagnostic)),true);
    for(const hasData of [false,true]){
      const result=failure('inventory',cause,{hasData});
      assert.equal(result.title,'SBX-Antwort nicht lesbar');
      assert.equal(result.message,'Die Sandbox-Liste konnte nicht verarbeitet werden. Versuche es erneut. Wenn der Fehler bestehen bleibt, prüfe, ob eine neuere Version von SBX oder SBX Launcher verfügbar ist.');
      assert.equal(result.details,cause);
    }
  }
  for(const variant of ['missing','daemon','timeout','timeoutEnglish']){
    assert.equal(isInvalidInventoryResponse(fixtureData.errors.inventory[variant]),false);
  }
  assert.equal(isInvalidInventoryResponse(undefined),false);
});

test('a removed sandbox asks the user to refresh instead of checking the terminal',()=>{
  for(const kind of ['terminal','shell']){
    const result=failure(kind,'Sandbox existiert nicht mehr. Bitte aktualisieren.');
    assert.equal(result.id,'sandbox-missing');
    assert.equal(result.title,'Sandbox nicht mehr verfügbar');
    assert.equal(result.details,'Sandbox existiert nicht mehr. Bitte aktualisieren.');
    assert.match(result.message,/Aktualisiere die Liste/);
    assert.doesNotMatch(result.message,/unterstütztes Terminal/);
  }
});

test('validation errors need no technical details',()=>{
  const result=failure('group-name');
  assert.match(result.message,/anderen Namen/);
  assert.equal(result.details,undefined);
});

test('sandbox organization write failures explain access rights and retain actionable diagnostics',()=>{
  const cause=fixtureData.errors.save_preferences;
  const result=failure('organization',cause);
  assert.equal(result.title,'Speichern fehlgeschlagen');
  assert.equal(result.message,'Die Änderungen konnten nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut. Deine Eingaben bleiben erhalten.');
  assert.equal(result.details,cause);
  assert.notEqual(failure('save',cause).message,result.message);
  assert.equal(isPreferencesReadError(cause),false);
});

test('group creation write failures show concise guidance and preserve technical details',()=>{
  const cause=fixtureData.errors.save_preferences;
  const result=failure('group-create',cause);
  assert.equal(result.title,'Gruppe nicht gespeichert');
  assert.equal(result.message,'Die Gruppe konnte nicht gespeichert werden. Prüfe den Schreibzugriff auf das Datenverzeichnis und versuche es erneut.');
  assert.equal(result.details,cause);
  assert.notEqual(failure('save',cause).message,result.message);
});

test('corrupt preferences explain manual correction or recreation with optional diagnostics',()=>{
  const cause=fixtureData.errors.load_preferences.invalid;
  assert.equal(isInvalidPreferences(new Error(cause)),true);
  assert.equal(isInvalidPreferences(fixtureData.errors.load_preferences.read),false);
  assert.equal(isInvalidPreferences(fixtureData.errors.inventory.invalid),false);
  const result=failure('preferences',cause);
  assert.equal(result.title,'Einstellungen beschädigt');
  assert.equal(result.message,'Die gespeicherten Einstellungen sind ungültig. Korrigiere die Datei anhand der technischen Details oder erstelle eine neue. Versuche es anschließend erneut.');
  assert.equal(result.details,cause);
  assert.equal(failure('preferences',fixtureData.errors.load_preferences.read).title,'Einstellungen nicht lesbar');
});

test('preferences read failures explain access rights and preserve path and OS diagnostics',()=>{
  for(const variant of ['read','readEnglish','readLocked']){
    const cause=fixtureData.errors.load_preferences[variant];
    assert.equal(isPreferencesReadError(new Error(cause)),true);
    const result=failure('preferences',cause);
    assert.equal(result.title,'Einstellungen nicht lesbar');
    assert.equal(result.message,'Die gespeicherten Einstellungen konnten nicht gelesen werden. Prüfe die Zugriffsrechte auf die Datei und das Datenverzeichnis. Versuche es anschließend erneut.');
    assert.equal(result.details,cause);
  }
  for(const cause of [undefined,fixtureData.errors.load_preferences.invalid,fixtureData.errors.save_preferences,fixtureData.errors.save_view_preferences]){
    assert.equal(isPreferencesReadError(cause),false);
  }
});

test('native error shapes retain diagnostic information',()=>{
  assert.equal(errorDetails(new Error('Zugriff verweigert')),'Zugriff verweigert');
  assert.equal(errorDetails(' Fehler '),'Fehler');
  assert.equal(errorDetails({code:5}),'{"code":5}');
  assert.equal(errorDetails(null),'');
  const circular={};circular.self=circular;
  assert.doesNotThrow(()=>errorDetails(circular));
});
