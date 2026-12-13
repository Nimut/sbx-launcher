import test from 'node:test';
import assert from 'node:assert/strict';
import {command,createGroup,groupName,groupNameExists,validName,deleteGroup,filterRows,groupHierarchy,groupSections,moveSandbox,rowsFrom,emptySettings,emptyEntry,settingsFromSnapshot} from '../models/sandbox.ts';
import {fixtureData} from './ui/fixtures.mjs';

test('group names are unique among siblings while existing identities and assignments are retained',()=>{
  const {view,...settings}=structuredClone(fixtureData.responses.load_preferences);
  const before=structuredClone(settings);
  assert.equal(groupNameExists(settings,'Backend','Web'),true);
  assert.equal(groupNameExists(settings,'Backend','Desktop'),false);
  assert.throws(()=>createGroup(settings,'Backend','Web'),/bereits vergeben/);
  const added=createGroup(settings,'Backend','Desktop',()=>'desktop-backend');
  const id=added.groups.find(id=>!settings.groups.includes(id));
  assert.notEqual(id,'Backend');
  assert.equal(groupName(added,id),'Backend');
  assert.equal(added.groupParents[id],'Desktop');
  assert.equal(added.entries['api-service'].group,'Backend');
  assert.deepEqual(settings,before);
  assert.equal(groupNameExists(added,'Backend','Desktop'),true);
  assert.throws(()=>createGroup(added,'Backend','Desktop'),/bereits vergeben/);
});

test('recreating a deleted group with the same name creates a new identity',()=>{
  const first=createGroup(emptySettings,'Project','',()=>'first');
  const oldId=first.groups[0];
  const removed=deleteGroup(first,oldId);
  const next=createGroup(removed,'Project','',()=>'second');
  assert.notEqual(next.groups[0],oldId);
  assert.equal(groupName(next,next.groups[0]),'Project');
  assert.equal(moveSandbox(next,'my-project',oldId),next);
});

test('root and child groups can share names without cycles or identity collisions',()=>{
  const {view,...settings}=structuredClone(fixtureData.responses.load_preferences);
  const child=createGroup(settings,'Web','Web',()=>'web-child');
  const childId=child.groups.find(id=>!settings.groups.includes(id));
  assert.equal(groupHierarchy(child).get(childId).path,'Web › Web');
  const root=createGroup(child,'Backend','',()=>'root-backend');
  const rootId=root.groups.find(id=>!child.groups.includes(id));
  assert.equal(groupHierarchy(root).get(rootId).path,'Backend');
  assert.equal(groupHierarchy(root).get('Backend').path,'Web › Backend');
  assert.throws(()=>createGroup(root,'Backend',''),/bereits vergeben/);
});

test('filtering and sections distinguish identical display names by their identities',()=>{
  const settings={groups:['Web','Desktop','web-child','desktop-child'],
    groupParents:{'web-child':'Web','desktop-child':'Desktop'},
    groupNames:{'web-child':'Backend','desktop-child':'Backend'},
    entries:{'project-a':{...emptyEntry,group:'web-child'},'project-b':{...emptyEntry,group:'desktop-child'}}};
  const rows=rowsFrom([{name:'project-a',agent:'codex',status:'running'},{name:'project-b',agent:'codex',status:'running'}],settings);
  const groups=groupHierarchy(settings);
  assert.deepEqual(filterRows(rows,{kind:'group',group:'web-child'},'',groups).map(row=>row.name),['project-a']);
  assert.deepEqual(filterRows(rows,{kind:'group',group:'Desktop'},'',groups).map(row=>row.name),['project-b']);
  assert.deepEqual(filterRows(rows,{kind:'all'},'Desktop › Backend',groups).map(row=>row.name),['project-b']);
  const sections=groupSections(groups,rows,{kind:'all'},'');
  const children=sections.flatMap(section=>section.children);
  assert.deepEqual(children.map(section=>section.name),['Backend','Backend']);
  assert.equal(new Set(children.map(section=>section.id)).size,2);
  assert.deepEqual(children.map(section=>section.count),[1,1]);
});

test('deleting one same-named branch preserves the other branch and its metadata',()=>{
  const settings={groups:['Web','Desktop','web-child','desktop-child','web-nested'],
    groupParents:{'web-child':'Web','desktop-child':'Desktop','web-nested':'web-child'},
    groupNames:{'web-child':'Backend','desktop-child':'Backend','web-nested':'Tools'},
    entries:{'project-a':{...emptyEntry,group:'web-nested',favorite:true,note:'Keep this note'},
      'project-b':{...emptyEntry,group:'desktop-child',label:'Keep this label'}}};
  const next=deleteGroup(settings,'web-child');
  assert.deepEqual(next.groups,['Web','Desktop','desktop-child']);
  assert.deepEqual(next.groupNames,{'desktop-child':'Backend'});
  assert.deepEqual(next.groupParents,{'desktop-child':'Desktop'});
  assert.deepEqual(next.entries['project-a'],{...settings.entries['project-a'],group:'Web'});
  assert.deepEqual(next.entries['project-b'],settings.entries['project-b']);
  assert.equal(groupHierarchy(next).get('desktop-child').path,'Desktop › Backend');
});

test('snapshot recreation retains display names and group lookups ignore inherited properties',()=>{
  const settings={groups:['constructor'],entries:{},groupNames:{},groupParents:{}};
  assert.equal(groupName(settings,'constructor'),'constructor');
  assert.equal(groupNameExists(settings,'constructor',''),true);
  const next=createGroup(settings,'constructor','constructor',()=>'child');
  const recreated=settingsFromSnapshot([],next);
  assert.deepEqual(recreated.groupNames,next.groupNames);
  assert.deepEqual(recreated.groupParents,next.groupParents);
  assert.equal(groupHierarchy(recreated).get('group-child').path,'constructor › constructor');
});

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
