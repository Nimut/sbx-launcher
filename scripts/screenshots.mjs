import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {dirname,join,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from '@playwright/test';
import {cases} from '../src/frontend/tests/ui/scenarios.mjs';
import {fixtureTime} from '../src/frontend/tests/ui/fixtures.mjs';
import {inspectFeatures,openApp} from '../src/frontend/tests/ui/support.mjs';
import {verifyScenario} from '../src/frontend/tests/ui/assertions.mjs';

const project=dirname(dirname(fileURLToPath(import.meta.url)));
const output=join(project,'screenshots');
const args=process.argv.slice(2);
const refPosition=args.indexOf('--ref');
const requestedRef=refPosition<0?null:args[refPosition+1];
let stopping=false;
if(args.includes('--help')){
  console.log('npm run screenshots                    Aktueller Arbeitsstand\nnpm run screenshots -- --ref v0.3.0     Genau ein Release/Git-Ref\n\nAusgabe: screenshots/vVERSION/ZEITSTEMPEL-COMMIT/ (gitignoriert)');
  process.exit(0);
}
const allowed=new Set(['--ref',...(requestedRef?[requestedRef]:[])]);
if(args.some(arg=>!allowed.has(arg)) || (refPosition>=0&&(!requestedRef||requestedRef.startsWith('--'))))throw Error('Ungültige Argumente. Siehe npm run screenshots -- --help.');
const git=(...command)=>execFileSync('git',command,{cwd:project,encoding:'utf8',maxBuffer:64*1024*1024}).trim();
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const localLink=path=>path.split(sep).join('/');
const style='body{margin:0;background:#f5f6f8;color:#24262b;font:14px/1.5 system-ui,sans-serif}main{max-width:1450px;margin:auto;padding:28px}h1{font-size:26px}h2{margin-top:30px}a{color:#75400f}small,.muted{color:#686b73}.notice{padding:14px 18px;background:#fff;border:1px solid #dfe1e5;border-radius:8px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px}.card{background:white;border:1px solid #dfe1e5;border-radius:8px;overflow:hidden}.card img{width:100%;height:auto;display:block}.caption{padding:10px 14px}.error{border-color:#d04e4e}.tag{font-size:11px;color:#a12626}code{overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;background:white}th,td{text-align:left;padding:10px;border-bottom:1px solid #dfe1e5}li{margin:5px 0}';
const documentHtml=(title,body)=>`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title><style>${style}</style></head><body><main>${body}</main></body></html>`;

async function saveGallery(directory,manifest){
  const sections=manifest.themes.map(theme=>{
    const pictures=manifest.results.filter(result=>result.theme===theme&&result.status==='captured').sort((a,b)=>{
      const position=picture=>cases.findIndex(scenario=>scenario.id===picture.id.replace(/-technical-details$/,''))*2+Number(picture.id.endsWith('-technical-details'));
      return position(a)-position(b);
    });
    return `<h2>${theme==='light'?'Light Mode':'Dark Mode'}</h2><div class="grid">${pictures.map(picture=>`<article class="card${picture.error?' error':''}"><a href="${escape(picture.file)}"><img loading="lazy" src="${escape(picture.file)}" alt="${escape(picture.title)}"></a><div class="caption">${picture.error?'<span class="tag">FEHLERZUSTAND · </span>':''}<strong>${escape(picture.title)}</strong><br><small>${escape(picture.viewport.width)} × ${escape(picture.viewport.height)} · ${escape(picture.file)}</small></div></article>`).join('')}</div>`;
  }).join('');
  const unavailable=manifest.results.filter(result=>result.status==='skipped');
  const failed=manifest.results.filter(result=>result.status==='failed');
  const page=documentHtml(`SBX Launcher ${manifest.version} – Screenshots`,`<p><a href="../../index.html">Alle Release-Läufe</a></p><h1>SBX Launcher ${escape(manifest.version)}</h1><p>${escape(manifest.source.ref??'Arbeitsstand')} · <code>${escape(manifest.source.commit)}</code> · ${escape(manifest.startedAt)}</p><div class="notice"><strong>Browser-Referenzbilder mit synthetischen Beispieldaten.</strong> Fehler werden über simulierte Tauri-Antworten ausgelöst. Diese Bilder dokumentieren die React-Oberfläche des angegebenen Quellstands. Betriebssystem: ${escape(manifest.runtime.platform)}. ${manifest.unavailableThemes.length?'Light Mode ist in dieser Version nicht implementiert.':''}</div>${sections}${unavailable.length?`<h2>Nicht verfügbare Ansichten</h2><ul>${unavailable.map(item=>`<li>${escape(item.theme)} / ${escape(item.title)}: ${escape(item.reason)}</li>`).join('')}</ul>`:''}${failed.length?`<h2>Fehlgeschlagene Aufnahmen</h2><ul>${failed.map(item=>`<li>${escape(item.theme)} / ${escape(item.title)}: ${escape(item.reason)}</li>`).join('')}</ul>`:''}<p><a href="manifest.json">Vollständiges Aufnahmeprotokoll</a></p>`);
  await writeFile(join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  await writeFile(join(directory,'index.html'),page);
}

async function readRuns(){
  const runs=[];
  for(const version of await readdir(output,{withFileTypes:true})){
    if(!version.isDirectory())continue;
    for(const run of await readdir(join(output,version.name),{withFileTypes:true})){
      if(!run.isDirectory())continue;
      const directory=join(output,version.name,run.name);
      try{runs.push({manifest:JSON.parse(await readFile(join(directory,'manifest.json'),'utf8')),directory});}catch{}
    }
  }
  return runs;
}

async function saveIndex(){
  const runs=await readRuns();
  runs.sort((a,b)=>b.manifest.startedAt.localeCompare(a.manifest.startedAt));
  await writeFile(join(output,'index.html'),documentHtml('SBX Launcher – Screenshot-Archiv',`<h1>Screenshot-Archiv</h1><p class="notice">Release-Ansichten und gezielt simulierte Fehlerzustände. Jeder Lauf bleibt separat erhalten. Details zu Herkunft, nicht verfügbaren Ansichten und Prüfergebnissen stehen im jeweiligen Aufnahmeprotokoll.</p><table><thead><tr><th>Version</th><th>Quelle</th><th>Aufgenommen</th><th>Ansichten</th><th>Status</th></tr></thead><tbody>${runs.map(({manifest,directory})=>`<tr><td><a href="${escape(localLink(relative(output,join(directory,'index.html'))))}">v${escape(manifest.version)}</a></td><td>${escape(manifest.source.ref??'Arbeitsstand')}<br><small>${escape(manifest.source.commit.slice(0,12))}</small></td><td>${escape(manifest.startedAt)}</td><td>${manifest.results.filter(item=>item.status==='captured').length} Bilder<br><small>${escape(manifest.themes.join(', '))}</small></td><td>${escape(manifest.status)}</td></tr>`).join('')}</tbody></table>`));
}

async function run(command,commandArgs,cwd){
  await new Promise((resolve,reject)=>{
    const child=spawn(command,commandArgs,{cwd,stdio:['ignore','pipe','pipe']});
    let tail='';
    const remember=data=>{tail=(tail+data).slice(-6000);};
    child.stdout.on('data',remember);child.stderr.on('data',remember);
    child.on('error',reject);
    child.on('close',code=>code===0?resolve():reject(Error(`${command} ${commandArgs.join(' ')} failed (${code}):\n${tail}`)));
  });
}

async function sourceFor(ref){
  if(!ref)return {directory:project,temporary:false,commit:git('rev-parse','HEAD'),ref:null,dirty:git('status','--porcelain=v1').split('\n').filter(Boolean)};
  const commit=git('rev-parse','--verify','--end-of-options',`${ref}^{commit}`);
  const directory=await mkdtemp(join(tmpdir(),'sbx-screenshot-release-'));
  try{
    const archive=execFileSync('git',['archive','--format=tar',commit],{cwd:project,maxBuffer:64*1024*1024});
    execFileSync('tar',['-xf','-','-C',directory],{input:archive});
    await inspectFeatures(directory);
    const npm=process.env.npm_execpath;
    if(!npm)throw Error('Historische Releases bitte über npm run screenshots starten (npm_execpath fehlt).');
    console.log(`${ref}: Installiere die festgeschriebenen Release-Abhängigkeiten …`);
    await run(process.execPath,[npm,'ci','--no-audit','--no-fund'],directory);
    return {directory,temporary:true,commit,ref,dirty:[]};
  }catch(error){await rm(directory,{recursive:true,force:true});throw error;}
}

async function captureRelease(ref){
  const source=await sourceFor(ref);
  let server,directory,manifest;
  try{
    const features=await inspectFeatures(source.directory);
    const config=JSON.parse(await readFile(join(source.directory,'src/backend/tauri.conf.json'),'utf8'));
    assert.match(config.version,/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/);
    const versionDirectory=join(output,`v${config.version}`);
    await mkdir(versionDirectory,{recursive:true});
    const startedAt=new Date().toISOString();
    const stamp=startedAt.replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
    directory=join(versionDirectory,`${stamp}-${source.commit.slice(0,12)}`);
    try{
      // Creating the directory exclusively also prevents concurrent runs from overwriting it.
      await mkdir(directory);
    }catch(error){
      if(error.code==='EEXIST')throw Error(`Der Screenshot-Ordner existiert bereits: ${directory}. Aufnahme abgebrochen; es wurden keine Screenshots erstellt.`,{cause:error});
      throw error;
    }
    try{
      browser=await chromium.launch({headless:true,args:process.platform==='linux'?['--no-sandbox']:[]});
    }catch(error){
      throw Error('Chromium konnte nicht gestartet werden. Zuerst npm run screenshots:install ausführen. Auf Linux ggf. zusätzlich die Playwright-Systemabhängigkeiten installieren.',{cause:error});
    }
    manifest={
      version:config.version,startedAt,status:'in-progress',fixtureTime,
      source:{ref:source.ref,commit:source.commit,dirty:source.dirty,lockSha256:createHash('sha256').update(await readFile(join(source.directory,'package-lock.json'))).digest('hex')},
      runtime:{platform:process.platform,node:process.version,browser:browser.version(),rendering:'Chromium browser, synthetic Tauri IPC'},
      features,themes:features.lightTheme?['dark','light']:['dark'],unavailableThemes:features.lightTheme?[]:[{theme:'light',reason:'Light Mode ist in diesem Release nicht implementiert.'}],results:[],
    };
    await saveGallery(directory,manifest);
    const vite=await import(pathToFileURL(join(source.directory,'node_modules/vite/dist/node/index.js')).href);
    server=await vite.createServer({configFile:join(source.directory,'vite.config.ts'),root:join(source.directory,'src/frontend'),server:{host:'127.0.0.1',port:0,strictPort:false,hmr:false},logLevel:'error',clearScreen:false});
    await server.listen();
    const address=server.httpServer.address();
    const url=`http://127.0.0.1:${address.port}`;
    for(const theme of manifest.themes){
      await mkdir(join(directory,theme),{recursive:true});
      for(const scenario of cases){
        if(stopping)throw Error('Aufnahme abgebrochen.');
        if(scenario.requires&&!features[scenario.requires]){
          manifest.results.push({id:scenario.id,title:scenario.title,theme,status:'skipped',reason:`Funktion ${scenario.requires} ist in diesem Release nicht vorhanden.`});
          continue;
        }
        const viewport=scenario.viewport??{width:1280,height:1000};
        const context=await browser.newContext({viewport,colorScheme:theme,locale:'de-DE',timezoneId:'Europe/Berlin',deviceScaleFactor:1,reducedMotion:'reduce'});
        let page;
        try{
          page=await context.newPage();
          const runtimeErrors=await openApp(page,{url,theme,features,scenario});
          if(scenario.run)await scenario.run(page,features);
          await verifyScenario(page,{scenario,features,theme,runtimeErrors});
          await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
          const record={id:scenario.id,title:scenario.title,theme,viewport,error:Boolean(scenario.error),status:'captured',file:`${theme}/${scenario.id}.png`};
          await page.screenshot({path:join(directory,record.file),fullPage:true,animations:'disabled',caret:'hide'});
          manifest.results.push(record);
          const technicalDetails=page.locator('.feedback details');
          if(scenario.error&&await technicalDetails.count()){
            await technicalDetails.evaluateAll(elements=>elements.forEach(element=>{element.open=true;}));
            const expanded={...record,id:`${scenario.id}-technical-details`,title:`${scenario.title} – technische Details`,file:`${theme}/${scenario.id}-technical-details.png`};
            await page.screenshot({path:join(directory,expanded.file),fullPage:true,animations:'disabled',caret:'hide'});
            manifest.results.push(expanded);
          }
        }catch(error){
          manifest.results.push({id:scenario.id,title:scenario.title,theme,viewport,status:'failed',reason:String(error)});
          console.error(`${ref??config.version} ${theme} ${scenario.id}: ${String(error).split('\n')[0]}`);
        }finally{await context.close();}
        await saveGallery(directory,manifest);
        console.log(`v${config.version} ${theme}: ${scenario.id} (${manifest.results.filter(result=>result.status==='captured').length} Bilder)`);
      }
    }
    manifest.finishedAt=new Date().toISOString();
    manifest.status=manifest.results.some(result=>result.status==='failed')?'failed':'complete';
    await saveGallery(directory,manifest);
    await saveIndex();
    console.log(`v${config.version}: ${manifest.status} – ${localLink(relative(project,directory))}`);
    return manifest;
  }catch(error){
    if(manifest){
      manifest.status=stopping?'aborted':'failed';
      manifest.finishedAt=new Date().toISOString();
      manifest.failureReason=String(error);
      await saveGallery(directory,manifest);
    }
    throw error;
  }finally{
    if(server)await server.close();
    createRequire(join(source.directory,'package.json'))('esbuild').stop();
    if(source.temporary){
      // Stop Vite's esbuild service before removing its executable on Windows.
      await rm(source.directory,{recursive:true,force:true,maxRetries:5,retryDelay:200});
    }
  }
}

await mkdir(output,{recursive:true});
let browser;
let failed=false;
const stop=()=>{stopping=true;void browser?.close().catch(()=>{});};
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
try{
  const manifest=await captureRelease(requestedRef);
  if(manifest.status!=='complete')failed=true;
}catch(error){failed=true;console.error(String(error));}
finally{if(browser){await browser.close();await saveIndex();}process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
console.log(`Galerie: ${join(output,'index.html')}`);
if(stopping)process.exitCode=130;
else if(failed)process.exitCode=1;
