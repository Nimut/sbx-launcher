import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const read=path=>readFileSync(path,'utf8').trim();
const readJson=path=>JSON.parse(read(path));
const target=process.env.TARGET;
const output=join(process.env.OUT_DIR,'licenses.json');
const cargo=(...args)=>execFileSync(process.env.CARGO??'cargo',args,{
  cwd:root,encoding:'utf8',maxBuffer:32*1024*1024,
});

const packages=[];
const texts=[];

// Select only alternatives we understand. Keep all notices for other expressions.
function selectedLicense(pkg){
  const declared=pkg.license;
  // context.rs has a separate Google MIT notice, despite the old Cargo slash syntax.
  if(pkg.name==='brotli-decompressor'&&declared==='BSD-3-Clause/MIT')return 'BSD-3-Clause AND MIT';
  if(declared==='(MIT OR Apache-2.0) AND Unicode-3.0')return 'MIT AND Unicode-3.0';
  if(!declared||/\bAND\b|[()]/.test(declared))return declared;
  const choices=declared.split(/ OR |\s*\/\s*/);
  return ['MIT','BSD-3-Clause','CC0-1.0'].find(id=>choices.includes(id))??declared;
}

// Only the compiled Rust code is distributed for these licenses.
const binaryWithoutText=new Set(['BSL-1.0','Zlib','CC0-1.0']);

function add(pkg,source,notices,license){
  const {name,version}=pkg;
  if(!license||(!notices.length&&!binaryWithoutText.has(license))||notices.some(text=>!text))
    throw Error(`Missing license for ${name} ${version}`);
  const unique=new Set(notices.map(text=>text.replace(/\r\n/g,'\n').replace(/\n{3,}/g,'\n\n')));
  const indices=[...unique].map(text=>{
    const index=texts.indexOf(text);
    return index<0?texts.push(text)-1:index;
  });
  packages.push({name,version,license,source,texts:indices});
}

// Filter only known alternatives. Preserve separate notices for third-party code.
const alternativesToMit=new Set([
  'unlicense','license-zlib','license-bsd','license-0bsd','license-apache',
  'license-apache-2.0','license-apache-2.0-with-llvm-exception',
]);
function noticesIn(directory,declared,selected){
  const files=readdirSync(directory,{withFileTypes:true})
    .filter(file=>file.isFile()&&/^(licen[cs]e|copying|copyright|notice|unlicense)\b/i.test(file.name.replaceAll('_','-'))
      &&!file.name.endsWith('.spdx'))
    .map(file=>file.name).sort();
  const choosingMit=selected!==declared&&(selected==='MIT'||selected==='MIT AND Unicode-3.0');
  const label=file=>file.toLowerCase().replaceAll('_','-').replace(/\.(md|txt)$/,'');
  if(choosingMit&&files.length&&!files.some(file=>label(file)==='license-mit'))
    throw Error(`Missing MIT text in ${directory}`);
  return files.filter(file=>{
    if(selected===declared)return true;
    if(choosingMit&&alternativesToMit.has(label(file)))return false;
    if(choosingMit&&declared.startsWith('Unlicense')&&file==='COPYING')return false;
    return !(selected==='BSD-3-Clause'&&label(file)==='license-apache');
  }).map(file=>read(join(directory,file)));
}

const bundled=file=>read(new URL(`./licenses/${file}.license`,import.meta.url));

// These crates omit the repository license from the published archive.
function repositoryNotices(pkg){
  if(pkg.repository==='https://github.com/madsmtm/objc2')return [bundled('objc2-mit')];
  if(['webview2-com','webview2-com-sys'].includes(pkg.name))return [bundled('webview2-com')];
  if(['alloc-stdlib','dlopen2'].includes(pkg.name))return [bundled(pkg.name)];
  return [];
}

// Metadata also contains build dependencies. Use the resolved runtime tree
// for the actual target to select the packages whose notices we include.
const common=['--locked','--offline'];
const tree=new Set(cargo('tree',...common,'-p','sbx-launcher','--target',target,'--edges','normal,no-proc-macro',
  '--prefix','none','--format','{p}').trim().split(/\r?\n/).slice(1).map(line=>line.replace(/ \(\*\)$/,'')));
const {packages:crates}=JSON.parse(cargo('metadata',...common,'--filter-platform',target,'--format-version','1'));
for(const pkg of crates){
  if(!tree.delete(`${pkg.name} v${pkg.version}`))continue;
  const license=selectedLicense(pkg);
  const source=license==='MPL-2.0'
    ?`https://crates.io/api/v1/crates/${pkg.name}/${pkg.version}/download`
    :`https://crates.io/crates/${pkg.name}/${pkg.version}`;
  if(binaryWithoutText.has(license)){
    add(pkg,source,[],license);
    continue;
  }
  const notices=noticesIn(dirname(pkg.manifest_path),pkg.license,license);
  if(!notices.length)notices.push(...repositoryNotices(pkg));
  if(pkg.name==='brotli-decompressor'&&pkg.license==='BSD-3-Clause/MIT')
    notices.push(bundled('brotli-decompressor-mit'));
  add(pkg,source,notices,license);
}

if(tree.size)throw Error(`Missing metadata for ${[...tree].join(', ')}`);

// npm marks packages used only by the toolchain or tests as dev.
const lock=readJson(join(root,'package-lock.json'));
for(const [path,entry] of Object.entries(lock.packages)){
  if(!path||entry.dev)continue;
  const directory=join(root,path);
  const pkg=readJson(join(directory,'package.json'));
  if(entry.version!==pkg.version)throw Error(`Run npm ci to update ${pkg.name}`);
  const license=selectedLicense(pkg);
  const notices=noticesIn(directory,pkg.license,license);
  // Lucide includes Feather icons under MIT (feathericons/feather v4.29.2).
  if(pkg.name==='lucide-react')notices.push(bundled('feather'));
  // The JS plugin ships only SPDX metadata. Its Rust counterpart ships the license texts.
  if(pkg.name==='@tauri-apps/plugin-clipboard-manager'&&!notices.length){
    const plugin=packages.find(item=>item.name==='tauri-plugin-clipboard-manager'&&item.version===pkg.version&&item.license===license);
    if(plugin)notices.push(...plugin.texts.map(index=>texts[index]));
  }
  add(pkg,`https://www.npmjs.com/package/${pkg.name}/v/${pkg.version}`,notices,license);
}
packages.sort((a,b)=>a.name.localeCompare(b.name,'en',{ignorePunctuation:true,sensitivity:'base'})
  ||a.version.localeCompare(b.version,'en',{numeric:true}));
writeFileSync(output,JSON.stringify({packages,texts}));
