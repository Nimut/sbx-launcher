import {test,expect} from '@playwright/test';
import {openApp,setFailures} from './support.mjs';
import {assertDataSuspended,assertHealthyPage} from './assertions.mjs';

const openButton=page=>page.getByRole('button',{name:'Neue Sandbox'});
const chooseButton=page=>page.getByRole('button',{name:'Ordner auswählen …'});
const selectDirectory=async(page,path)=>{
  await page.evaluate(path=>{window.__SBX_SCREENSHOTS__.selectedDirectory=path;},path);
  await chooseButton(page).click();
};

test('Ordnerauswahl, Abbruch und Namensvorschlag bei leerer Liste',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{empty:true}}});
  await openButton(page).click();
  const dialog=page.getByRole('dialog',{name:'Neue Sandbox'});
  const dir=dialog.getByLabel('Projektordner');
  const name=dialog.getByLabel('Anzeigename');
  const agent=dialog.getByRole('combobox',{name:'Agent'});
  const path='D:\\Projekte\\Mein.Büro & 日本語';
  await agent.selectOption('codex');
  await selectDirectory(page,path);
  await expect(dir).toHaveValue(path);
  await expect(name).toHaveValue('codex-Mein.Büro & 日本語');
  await selectDirectory(page,null);
  await expect(dir).toHaveValue(path);
  await expect(name).toHaveValue('codex-Mein.Büro & 日本語');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests
    .filter(r=>r.command==='select_host_directory').map(r=>r.args))).toEqual([{initialDirectory:null},{initialDirectory:path}]);
  await name.fill('mein-projekt');
  await selectDirectory(page,'/home/dev/web');
  await agent.selectOption('claude');
  await expect(name).toHaveValue('mein-projekt');
  await dialog.getByRole('button',{name:'Namensvorschlag übernehmen'}).click();
  await expect(name).toHaveValue('claude-web');
  await expect(dialog.getByRole('button',{name:'Anlegen'})).toBeEnabled();
  await name.fill('default');
  await expect(dialog.getByRole('button',{name:'Anlegen'})).toBeEnabled();
  await dir.clear();
  await expect(dialog.getByRole('button',{name:'Anlegen'})).toBeDisabled();
  await dir.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(openButton(page)).toBeFocused();
  await openButton(page).click();
  await expect(dir).toHaveValue('');
  await expect(name).toHaveValue('');
  await dialog.getByRole('button',{name:'Abbrechen'}).click();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(c=>['create_sandbox','update_sandbox_entry'].includes(c)))).toEqual([]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Fehler bei der Ordnerauswahl erhält die Eingaben und erlaubt einen neuen Versuch',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{failures:{directory:true}}}});
  await openButton(page).click();
  const dialog=page.getByRole('dialog');
  const dir=dialog.getByLabel('Projektordner');
  await dir.fill('/alt');
  await chooseButton(page).click();
  await expect(dialog.getByRole('alert')).toContainText('Ordnerauswahl fehlgeschlagen');
  await expect(dir).toHaveValue('/alt');
  await setFailures(page,{directory:false});
  await selectDirectory(page,'/neu');
  await expect(dir).toHaveValue('/neu');
  await expect(dialog.getByRole('alert')).toBeHidden();
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Ressourcen lassen sich unabhängig setzen und auf SBX-Standard zurücksetzen',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{viewport:{width:800,height:520}}});
  await openButton(page).click();
  const dialog=page.getByRole('dialog');
  const fields=dialog.getByRole('spinbutton');
  const summary=dialog.locator('summary');
  await expect(summary).toContainText('SBX-Standard');
  await expect(fields).toHaveCount(0);
  await summary.click();
  await expect(fields).toHaveCount(4);
  await expect(fields.last()).toBeInViewport({ratio:1});
  const resources=[['CPUs','3'],['Arbeitsspeicher (MiB)','1536'],['Sandbox-Speicher (GiB)','37'],['Docker-Speicher (GiB)','19']];
  for(const [label,value] of resources){
    const field=dialog.getByLabel(label,{exact:true});
    await expect(field).toHaveValue('');
    await field.fill(value);
  }
  await summary.click();
  await expect(summary).toContainText('3 CPUs · 1536 MiB RAM · 37 GiB Sandbox · 19 GiB Docker');
  await summary.click();
  for(const [label,value] of resources){
    const field=dialog.getByLabel(label,{exact:true});
    await expect(field).toHaveValue(value);
    await field.clear();
    await expect(field).toHaveValue('');
    await expect(field).toHaveAttribute('placeholder','SBX-Standard');
  }
  await expect(dialog.getByRole('button',{name:'Anlegen'})).toBeDisabled();
  await expect(dialog.getByRole('button',{name:'Abbrechen'})).toBeInViewport();
  await summary.click();
  await expect(summary).toContainText('SBX-Standard');
  await assertHealthyPage(page,{theme,runtimeErrors});
});

async function prepareCreation(page){
  await openButton(page).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Projektordner').fill('/home/dev/web');
  await dialog.getByLabel('Agent').selectOption('codex');
  return dialog;
}

const creationRequests=page=>page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests
  .filter(r=>r.command==='create_sandbox').map(r=>r.args.request));

test('Anlegen läuft im Hintergrund, behält die Auswahl und aktualisiert die Liste',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{creating:true}}});
  const dialog=await prepareCreation(page);
  const submit=dialog.getByRole('button',{name:'Anlegen'});
  await dialog.getByLabel('Anzeigename').fill('web-portal');
  await expect(submit).toBeEnabled();
  await dialog.getByLabel('Anzeigename').fill('Mein.Web & Büro');
  await dialog.locator('summary').click();
  await dialog.getByLabel('CPUs').fill('3');
  await dialog.getByLabel('Arbeitsspeicher (MiB)').fill('511');
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Arbeitsspeicher (MiB)').fill('1536');
  await dialog.getByLabel('Sandbox-Speicher (GiB)').fill('37');
  await dialog.getByLabel('Docker-Speicher (GiB)').fill('19');
  await dialog.locator('summary').click();
  await submit.click();
  await expect(dialog).toBeHidden();
  const pending=page.getByRole('button',{name:'Wird angelegt …'});
  await expect(pending).toBeDisabled();
  await expect(pending.locator('.progress-fill')).toBeVisible();
  expect(await pending.locator('.progress-fill').evaluate(el=>getComputedStyle(el,'::after').content)).toBe('none');
  await expect(page.getByRole('status')).toHaveText('Sandbox „Mein.Web & Büro“ wird angelegt …');
  expect(await creationRequests(page)).toEqual([{agent:'codex',projectDir:'/home/dev/web',
    cpus:3,memoryMib:1536,rootSizeGib:37,dockerSizeGib:19}]);

  await page.getByLabel('Sandboxes suchen').fill('rust-lab');
  await page.locator('.sandbox').first().click();
  await page.locator('.launch-buttons .primary').click();
  await page.getByRole('button',{name:'Linux-Shell',exact:true}).click();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='launch_sandbox').map(r=>r.args)))
    .toEqual([{name:'rust-lab',kind:'start'},{name:'rust-lab',kind:'shell'}]);
  await page.evaluate(()=>{window.__SBX_SCREENSHOTS__.loading=true;});
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Sandboxes werden aktualisiert …');
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishCreation());
  await page.evaluate(()=>window.__SBX_SCREENSHOTS__.finishLoading());
  await expect(page.getByRole('status')).toHaveText('Sandbox „Mein.Web & Büro“ wurde angelegt.');
  await expect(openButton(page)).toBeEnabled();
  await expect(page.getByLabel('Sandboxes suchen')).toHaveValue('rust-lab');
  await expect(page.locator('.sandbox.selected')).toContainText('rust-lab');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls.filter(c=>c==='inventory'))).toHaveLength(3);
  await page.getByLabel('Sandboxes suchen').clear();
  const created=page.locator('.sandbox[data-sandbox-name="sbx-assigned"]');
  await expect(created).toContainText('Mein.Web & Büro');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='update_sandbox_entry').map(r=>r.args)))
    .toEqual([{name:'sbx-assigned',changes:{label:'Mein.Web & Büro'}}]);
  await created.click();
  await expect(page.locator('.detail-name h2')).toHaveText('Mein.Web & Büro');
  await expect(page.locator('.detail-name p')).toHaveText('sbx-assigned');
  await page.locator('.launch-buttons .primary').click();
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.requests.filter(r=>r.command==='launch_sandbox').at(-1).args))
    .toEqual({name:'sbx-assigned',kind:'start'});
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Nach einem Fehler lassen sich die Eingaben korrigieren und erneut absenden',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{failures:{creation:true}}}});
  const dialog=await prepareCreation(page);
  await dialog.locator('summary').click();
  await dialog.getByLabel('CPUs').fill('2');
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  const issue=page.locator('#sandbox-create-feedback');
  await expect(issue).toContainText('Sandbox nicht angelegt');
  await expect(page.locator('.progress-fill')).toHaveCount(0);
  await issue.getByRole('button',{name:'Bearbeiten'}).click();
  await expect(dialog.getByLabel('Projektordner')).toHaveValue('/home/dev/web');
  await expect(dialog.getByLabel('Agent')).toHaveValue('codex');
  await expect(dialog.getByLabel('Anzeigename')).toHaveValue('codex-web');
  await expect(dialog.locator('summary')).toContainText('2 CPUs');
  await dialog.getByLabel('Projektordner').fill('/valid');
  await setFailures(page,{creation:false});
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  await expect(page.getByRole('status')).toHaveText('Sandbox „codex-web“ wurde angelegt.');
  expect((await creationRequests(page))[1]).toEqual({agent:'codex',projectDir:'/valid',cpus:2});
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('macOS sperrt bei gestopptem Dienst das Anlegen und behält den Entwurf nach der Prüfung',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,fixturePlatform:'macos',
    scenario:{options:{failures:{creation:'sbxStopped'}}}});
  const dialog=await prepareCreation(page);
  await dialog.getByLabel('Anzeigename').fill('Mein.Web');
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  const issue=page.locator('#inventory-feedback');
  await expect(issue).toContainText('SBX-Dienst nicht gestartet');
  await expect(page.locator('#sandbox-create-feedback')).toHaveCount(0);
  await assertDataSuspended(page);
  await expect(openButton(page)).toBeDisabled();
  await setFailures(page,{creation:false});
  await issue.getByRole('button',{name:'Erneut prüfen'}).click();
  await expect(issue).toBeHidden();
  await openButton(page).click();
  await expect(dialog.getByLabel('Anzeigename')).toHaveValue('Mein.Web');
  await expect(dialog.getByLabel('Projektordner')).toHaveValue('/home/dev/web');
  expect(await creationRequests(page)).toHaveLength(1);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Bei fehlgeschlagener Aktualisierung wird nur die Liste erneut abgefragt',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme});
  const dialog=await prepareCreation(page);
  await setFailures(page,{inventory:'timeout'});
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  const issue=page.locator('#inventory-feedback');
  await expect(issue).toBeVisible();
  await setFailures(page,{inventory:null});
  await issue.getByRole('button',{name:'Erneut prüfen'}).click();
  await expect(issue).toBeHidden();
  await expect(openButton(page)).toBeEnabled();
  await expect(page.locator('[data-sandbox-name="sbx-assigned"] strong')).toHaveText('codex-web');
  expect(await creationRequests(page)).toEqual([{agent:'codex',projectDir:'/home/dev/web'}]);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Ein leerer Anzeigename übernimmt den SBX-Namen ohne Einstellungen zu schreiben',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme});
  const dialog=await prepareCreation(page);
  await dialog.getByLabel('Anzeigename').clear();
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  await expect(page.getByRole('status')).toHaveText('Sandbox „sbx-assigned“ wurde angelegt.');
  await expect(page.locator('[data-sandbox-name="sbx-assigned"] strong')).toHaveText('sbx-assigned');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls)).not.toContain('update_sandbox_entry');
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Bei einem Schreibfehler wird nur der Anzeigename erneut gespeichert',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{failures:{save:true}}}});
  const dialog=await prepareCreation(page);
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  const issue=page.locator('#organization-feedback-sbx-assigned');
  await expect(issue).toBeVisible();
  await setFailures(page,{save:false});
  await issue.getByRole('button',{name:'Erneut versuchen'}).click();
  await expect(issue).toBeHidden();
  await expect(page.locator('[data-sandbox-name="sbx-assigned"] strong')).toHaveText('codex-web');
  expect(await creationRequests(page)).toHaveLength(1);
  await assertHealthyPage(page,{theme,runtimeErrors});
});

test('Bei mehreren neuen Sandboxes desselben Agenten bleibt der Anzeigename unzugeordnet',async({page,baseURL},testInfo)=>{
  const theme=testInfo.project.name;
  const runtimeErrors=await openApp(page,{url:baseURL,theme,scenario:{options:{creating:true}}});
  const dialog=await prepareCreation(page);
  await dialog.getByRole('button',{name:'Anlegen'}).click();
  await page.evaluate(()=>{
    const state=window.__SBX_SCREENSHOTS__;
    state.inventory=[...state.inventory,{name:'parallel',agent:'codex',status:'running'}];
    state.finishCreation();
  });
  await expect(page.getByRole('status')).toContainText('Bitte den Anzeigenamen in der Detailansicht eintragen');
  expect(await page.evaluate(()=>window.__SBX_SCREENSHOTS__.calls)).not.toContain('update_sandbox_entry');
  await assertHealthyPage(page,{theme,runtimeErrors});
});
