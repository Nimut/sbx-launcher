import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixtureDataForPlatform,installFixtures} from './fixtures.mjs';

export async function inspectFeatures(directory){
  const service=await readFile(join(directory,'src/frontend/services/sbxApi.ts'),'utf8');
  const unifiedPreferences=['load_preferences','save_preferences','save_view_preferences'].every(command=>service.includes(command));
  if(!unifiedPreferences)throw Error('Dieser Quellstand wird von den UI-Tests nicht unterstützt. Benötigt wird settings.json mit den Befehlen load_preferences, save_preferences und save_view_preferences.');
  const app=await readFile(join(directory,'src/frontend/app/App.tsx'),'utf8');
  const css=await readFile(join(directory,'src/frontend/styles/app.css'),'utf8');
  const themeFile=join(directory,'src/frontend/components/useTheme.ts');
  return {
    lightTheme:css.includes('data-theme="light"'),nestedGroups:app.includes('groupHierarchy'),
    groupEditing:app.includes('editingGroups'),resizableColumns:app.includes('useResizableColumns'),
    feedback:app.includes("from '../components/Feedback'"),duplicateGroupError:app.includes('Dieser Gruppenname')||app.includes("failure('group-name')"),
    unifiedPreferences,
    errorCodes:service.includes("models/errors"),
    typedInventoryErrors:(await readFile(join(directory,'src/frontend/models/feedback.ts'),'utf8')).includes("errorCode(cause)==='SBX_UNAVAILABLE'"),
    windowTheme:existsSync(themeFile)&&(await readFile(themeFile,'utf8')).includes('setTheme'),
    compactStatuses:app.includes('compact=false'),detailHeader:app.includes('detail-name'),
    initialThemeError:app.includes('initialThemeError')||app.includes('initialThemeSave'),
    deferredWindow:app.includes('useStartupWindow'),
    minimumSbxVersion:app.includes('isSbxVersionUnsupported'),
    hideUnavailableSbx:app.includes('isSbxUnavailable'),
    hideUnavailableDocker:app.includes('isDockerUnavailable'),
    suspendInventoryOnTimeout:app.includes('isInventoryTimeout'),
    suspendInventoryOnInvalidResponse:app.includes('isInvalidInventoryResponse'),
    recreatePreferences:app.includes('api.recreatePreferences'),
    blockUnreadablePreferences:app.includes('isPreferencesReadError'),
    organizationFeedback:app.includes('organizationErrors'),
    groupCreateFeedback:app.includes('groupCreateError'),
    groupDeleteFeedback:app.includes('groupDeleteErrors'),
    scopedGroupNames:app.includes('groupNameExists'),
    terminalFeedbackAboveButtons:app.includes('terminalFeedbackAboveButtons'),
    shellFeedbackAboveButtons:app.includes("actionError?.error.id==='shell'"),
    missingSandboxFeedback:app.includes('missingSandboxErrors'),
    compactClipboardFeedback:app.includes('compactClipboardFeedback'),
    centralThemeWriteError:(await readFile(join(directory,'src/frontend/models/feedback.ts'),'utf8')).includes('Die gewählte Darstellung ist aktiv'),
    windowFrameFeedback:(await readFile(join(directory,'src/frontend/models/feedback.ts'),'utf8')).includes('Fensterrahmen nicht angepasst'),
    columnWriteFeedback:(await readFile(join(directory,'src/frontend/models/feedback.ts'),'utf8')).includes('Die gewählten Größen gelten für diese Sitzung'),
    independentThemeRetries:app.includes('themeState.retryStorage')&&app.includes('themeState.retryWindow'),
    newestErrorFirst:app.includes('nextFailureSequence')&&app.includes('notices.sort'),
    stableErrorOrder:app.includes('keepFailureOrder')&&app.includes('notices.sort'),
  };
}

export async function openApp(page,{url,theme,features,scenario={},fixturePlatform='windows'}){
  const runtimeErrors=[];
  page.on('pageerror',error=>runtimeErrors.push(String(error)));
  page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(30000);
  await page.setViewportSize(scenario.viewport??{width:1280,height:1000});
  await page.addInitScript(installFixtures,{theme,features,fixtures:fixtureDataForPlatform(fixturePlatform),options:scenario.options??{}});
  await page.goto(url,{waitUntil:'networkidle'});
  await page.locator('.app').waitFor();
  if(!scenario.loading)await page.waitForFunction(()=>![...document.querySelectorAll('p.empty')].some(element=>element.textContent.includes('werden geladen')));
  return runtimeErrors;
}

export const setFailures=(page,patch)=>page.evaluate(patch=>Object.assign(window.__SBX_SCREENSHOTS__.failures,patch),patch);
