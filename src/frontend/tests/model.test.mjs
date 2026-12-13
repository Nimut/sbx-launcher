import test from 'node:test';
import assert from 'node:assert/strict';
import {command,validName,deleteGroup,filterRows,groupHierarchy,groupSections,moveSandbox,rowsFrom,emptySettings,emptyEntry,settingsFromSnapshot} from '../models/sandbox.ts';
import {fixtureData} from './ui/fixtures.mjs';

test('new settings retain all loaded metadata and add known sandboxes without inventing metadata',()=>{
  const {view,...settings}=structuredClone(fixtureData.responses.load_preferences);
  const original=structuredClone(settings);
  const inventory=fixtureData.responses.inventory.filter(item=>item.name!=='web-portal');
  inventory.push({name:'new-project',agent:'codex',status:'running'});
  const result=settingsFromSnapshot(inventory,settings);
  assert.deepEqual(result.groups,settings.groups);
  assert.deepEqual(result.groupParents,settings.groupParents);
  for(const [name,entry] of Object.entries(settings.entries))assert.deepEqual(result.entries[name],entry);
  assert.deepEqual(result.entries['new-project'],emptyEntry);
  assert.deepEqual(settings,original);
});

test('new settings without a loaded snapshot contain only known sandbox names and empty metadata',()=>{
  const result=settingsFromSnapshot(fixtureData.responses.inventory,emptySettings);
  assert.deepEqual(result.groups,[]);
  assert.deepEqual(Object.keys(result.entries),fixtureData.responses.inventory.map(item=>item.name));
  for(const entry of Object.values(result.entries))assert.deepEqual(entry,emptyEntry);
  assert.deepEqual(emptySettings,{groups:[],entries:{}});
});
test('safe command strings',()=>{assert.equal(command('my-project'),'sbx run --name my-project');assert.equal(command('my-project','shell'),'sbx exec -it my-project bash');for(const n of ['--help','a;b','a & b','../../x','default','a..b','a"b']){assert.equal(validName(n),false);assert.throws(()=>command(n));}});
test('filter favorites, groups and text',()=>{const rows=rowsFrom([{name:'project-a',agent:'codex',status:'running'},{name:'project-b',agent:'codex',status:'stopped'}],{groups:['Work'],entries:{'project-a':{group:'Work',favorite:true,label:'Analyse',note:''}}});assert.equal(filterRows(rows,{kind:'favorites'},'').length,1);assert.equal(filterRows(rows,{kind:'group',group:'Work'},'analyse').length,1);assert.equal(filterRows(rows,{kind:'ungrouped'},'').length,1);assert.equal(filterRows(rows,{kind:'all'},'absent').length,0);assert.equal(rowsFrom([{name:'constructor',agent:'',status:''}],emptySettings)[0].group,'');});
test('group metadata persists in rows and search includes notes',()=>{const settings={groups:['Work'],entries:{'my-project':{group:'Work',favorite:true,label:'Projekt',note:'Notiz'}}};const rows=rowsFrom([{name:'my-project',agent:'codex',status:'running'}],settings);assert.equal(rows[0].note,'Notiz');assert.equal(filterRows(rows,{kind:'all'},'notiz').length,1);assert.equal(filterRows(rows,{kind:'group',group:'Other'},'').length,0);});

test('subgroups appear under their parents and are included in parent filters',()=>{
  const settings = {
    groups:['Infra','Containers','Work','Other'],
    groupParents:{Infra:'Work',Containers:'Infra'},
    entries:{'project-a':{group:'Containers'},'project-b':{group:'Other'}},
  };
  const groups = groupHierarchy(settings);
  assert.deepEqual([...groups.keys()],['Other','Work','Infra','Containers']);
  assert.equal(groups.get('Containers').path,'Work › Infra › Containers');
  const rows = rowsFrom([{name:'project-a'},{name:'project-b'}],settings);
  assert.deepEqual(filterRows(rows,{kind:'group',group:'Work'},'infra',groups).map(row=>row.name),['project-a']);
  assert.deepEqual(filterRows(rows,{kind:'group',group:'Containers'},'',groups).map(row=>row.name),['project-a']);
});

test('moving a sandbox changes only its group and can clear the assignment',()=>{
  const entry = {group:'Work',favorite:true,label:'Projekt',note:'Notiz'};
  const settings = {groups:['Work','Infra'],groupParents:{Infra:'Work'},entries:{'project-a':entry}};
  const moved = moveSandbox(settings,'project-a','Infra');
  assert.deepEqual(moved.entries['project-a'],{...entry,group:'Infra'});
  assert.equal(settings.entries['project-a'].group,'Work');
  assert.equal(moved.groupParents,settings.groupParents);
  assert.equal(moveSandbox(moved,'project-a','').entries['project-a'].group,'');
  assert.equal(moveSandbox(moved,'project-a','Missing'),moved);
  assert.equal(moveSandbox(moved,'project-a','Infra'),moved);
  assert.equal(moveSandbox(settings,'project-b','Infra').entries['project-b'].group,'Infra');
});

test('list sections nest matching sandboxes under their ancestor groups',()=>{
  const settings = {groups:['Work','Infra','Empty'],groupParents:{Infra:'Work'},entries:{
    'project-a':{group:'Infra',favorite:true},'project-b':{group:'Work',favorite:false},
  }};
  const rows = rowsFrom([{name:'project-a'},{name:'project-b'}],settings);
  const groups = groupHierarchy(settings);
  const all = {kind:'all'};
  const favorites = {kind:'favorites'};
  const sections = groupSections(groups,filterRows(rows,all,'',groups),all,'');
  assert.deepEqual(sections.map(section=>section.name),['Empty','Work']);
  assert.equal(sections[1].count,2);
  assert.deepEqual(sections[1].children.map(section=>section.name),['Infra']);
  const filtered = groupSections(groups,filterRows(rows,favorites,'',groups),favorites,'');
  assert.deepEqual(filtered.map(section=>section.name),['Work']);
  assert.equal(filtered[0].count,1);
  assert.equal(filtered[0].children[0].rows[0].name,'project-a');
  const infra = {kind:'group',group:'Infra'};
  assert.deepEqual(groupSections(groups,filterRows(rows,infra,'',groups),infra,'').map(section=>section.name),['Infra']);
});

test('deleting a group removes its whole branch and preserves sandbox metadata',()=>{
  const entry = {group:'Infra',label:'Projekt',favorite:true,note:'Notiz'};
  const nested = {...entry,group:'Shell'};
  const other = {...entry,group:'Docs'};
  const settings = {
    groups:['Work','Infra','Tools','Shell','Docs','Other'],
    groupParents:{Infra:'Work',Tools:'Infra',Shell:'Tools',Docs:'Other'},
    entries:{'project-a':entry,'project-b':nested,'project-c':other},
  };
  const next = deleteGroup(settings,'Infra');
  assert.deepEqual(next.groups,['Work','Docs','Other']);
  assert.deepEqual(next.groupParents,{Docs:'Other'});
  assert.deepEqual(next.entries,{'project-a':{...entry,group:'Work'},'project-b':{...nested,group:'Work'},'project-c':other});
  assert.equal(settings.entries['project-a'].group,'Infra');

  const withoutRoot = deleteGroup(settings,'Work');
  assert.deepEqual(withoutRoot.groups,['Docs','Other']);
  assert.deepEqual(withoutRoot.groupParents,{Docs:'Other'});
  assert.equal(withoutRoot.entries['project-b'].group,'');
  assert.equal(deleteGroup(settings,'Missing'),settings);
});
