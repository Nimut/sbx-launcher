import test from 'node:test';
import assert from 'node:assert/strict';
import {command,createGroup,groupNameExists,validName,deleteGroup,filterRows,firstVisibleSandbox,groupHierarchy,groupSections,moveSandbox,rowsFrom,emptySettings,emptyEntry,settingsFromSnapshot} from '../models/sandbox.ts';
import {fixtureData,groupIds} from './ui/fixtures.mjs';

test('group names are unique among siblings while existing identities and assignments are retained',()=>{
  const {view,...settings}=structuredClone(fixtureData.responses.load_preferences);
  const before=structuredClone(settings);
  assert.equal(groupNameExists(settings,'Backend',groupIds.Web),true);
  assert.equal(groupNameExists(settings,'Backend',groupIds.Desktop),false);
  assert.throws(()=>createGroup(settings,'Backend',groupIds.Web),/bereits vergeben/);
  const added=createGroup(settings,'Backend',groupIds.Desktop);
  const id=added.groups.find(id=>!settings.groups.includes(id));
  assert.match(id,/^group-[0-9a-f-]{36}$/);
  assert.equal(added.groupNames[id],'Backend');
  assert.equal(added.groupParents[id],groupIds.Desktop);
  assert.equal(added.entries['api-service'].group,groupIds.Backend);
  assert.deepEqual(settings,before);
  assert.equal(groupNameExists(added,'Backend',groupIds.Desktop),true);
  assert.throws(()=>createGroup(added,'Backend',groupIds.Desktop),/bereits vergeben/);
});

test('recreating a deleted group with the same name creates a new identity',()=>{
  const first=createGroup(emptySettings,'Project','');
  const oldId=first.groups[0];
  const removed=deleteGroup(first,oldId);
  const next=createGroup(removed,'Project','');
  assert.notEqual(next.groups[0],oldId);
  assert.equal(next.groupNames[next.groups[0]],'Project');
  assert.equal(moveSandbox(next,'my-project',oldId),next);
});

test('root and child groups can share names without cycles or identity collisions',()=>{
  const {view,...settings}=structuredClone(fixtureData.responses.load_preferences);
  const child=createGroup(settings,'Web',groupIds.Web);
  const childId=child.groups.find(id=>!settings.groups.includes(id));
  assert.equal(groupHierarchy(child).get(childId).path,'Web › Web');
  const root=createGroup(child,'Backend','');
  const rootId=root.groups.find(id=>!child.groups.includes(id));
  assert.equal(groupHierarchy(root).get(rootId).path,'Backend');
  assert.equal(groupHierarchy(root).get(groupIds.Backend).path,'Web › Backend');
  assert.throws(()=>createGroup(root,'Backend',''),/bereits vergeben/);
});

function sharedBranches(){
  const web=createGroup(emptySettings,'Web');
  const roots=createGroup(web,'Desktop');
  const [webId,desktopId]=roots.groups;
  const first=createGroup(roots,'Backend',webId);
  const settings=createGroup(first,'Backend',desktopId);
  const [,,webChild,desktopChild]=settings.groups;
  return {settings,webId,desktopId,webChild,desktopChild};
}

test('filtering and sections distinguish identical display names by their identities',()=>{
  const {settings,desktopId,webChild,desktopChild}=sharedBranches();
  settings.entries={'project-a':{...emptyEntry,group:webChild},'project-b':{...emptyEntry,group:desktopChild}};
  const rows=rowsFrom([{name:'project-a',agent:'codex',status:'running'},{name:'project-b',agent:'codex',status:'running'}],settings);
  const groups=groupHierarchy(settings);
  assert.deepEqual(filterRows(rows,{kind:'group',group:webChild},'',groups).map(row=>row.name),['project-a']);
  assert.deepEqual(filterRows(rows,{kind:'group',group:desktopId},'',groups).map(row=>row.name),['project-b']);
  assert.deepEqual(filterRows(rows,{kind:'all'},'Desktop › Backend',groups).map(row=>row.name),['project-b']);
  const sections=groupSections(groups,rows,{kind:'all'},'');
  const children=sections.flatMap(section=>section.children);
  assert.deepEqual(children.map(section=>section.name),['Backend','Backend']);
  assert.equal(new Set(children.map(section=>section.id)).size,2);
  assert.deepEqual(children.map(section=>section.count),[1,1]);
});

test('deleting one same-named branch preserves the other branch and its metadata',()=>{
  const {settings,webId,desktopId,webChild,desktopChild}=sharedBranches();
  const nested=createGroup(settings,'Tools',webChild);
  nested.entries={
    'project-a':{...emptyEntry,group:nested.groups.at(-1),favorite:true,note:'Keep this note'},
    'project-b':{...emptyEntry,group:desktopChild,label:'Keep this label'},
  };
  const next=deleteGroup(nested,webChild);
  assert.deepEqual(next.groups,[webId,desktopId,desktopChild]);
  assert.deepEqual(next.groupNames,{[webId]:'Web',[desktopId]:'Desktop',[desktopChild]:'Backend'});
  assert.deepEqual(next.groupParents,{[desktopChild]:desktopId});
  assert.deepEqual(next.entries['project-a'],{...nested.entries['project-a'],group:webId});
  assert.deepEqual(next.entries['project-b'],nested.entries['project-b']);
  assert.equal(groupHierarchy(next).get(desktopChild).path,'Desktop › Backend');
});

test('snapshot recreation retains group names and parent identities',()=>{
  const settings=createGroup(emptySettings,'constructor');
  assert.equal(groupNameExists(settings,'constructor',''),true);
  const next=createGroup(settings,'constructor',settings.groups[0]);
  const recreated=settingsFromSnapshot([],next);
  assert.deepEqual(recreated.groupNames,next.groupNames);
  assert.deepEqual(recreated.groupParents,next.groupParents);
  assert.equal(groupHierarchy(recreated).get(next.groups[1]).path,'constructor › constructor');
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
  assert.deepEqual(emptySettings,{groups:[],groupNames:{},entries:{}});
});
test('safe command strings',()=>{assert.equal(command('my-project'),'sbx run --name my-project');assert.equal(command('my-project','shell'),'sbx exec -it my-project bash');for(const n of ['--help','a;b','a & b','../../x','default','a..b','a"b']){assert.equal(validName(n),false);assert.throws(()=>command(n));}});

test('filter favorites, groups and text',()=>{
  const settings=createGroup(emptySettings,'Work');
  const [work]=settings.groups;
  settings.entries={'project-a':{group:work,favorite:true,label:'Analyse',note:''}};
  const rows=rowsFrom([{name:'project-a',agent:'codex',status:'running'},{name:'project-b',agent:'codex',status:'stopped'}],settings);
  const groups=groupHierarchy(settings);
  assert.equal(filterRows(rows,{kind:'favorites'},'',groups).length,1);
  assert.equal(filterRows(rows,{kind:'group',group:work},'analyse',groups).length,1);
  assert.equal(filterRows(rows,{kind:'ungrouped'},'',groups).length,1);
  assert.equal(filterRows(rows,{kind:'all'},work,groups).length,0);
  assert.equal(rowsFrom([{name:'constructor',agent:'',status:''}],emptySettings)[0].group,'');
});

test('group metadata persists in rows and search includes notes',()=>{
  const settings=createGroup(emptySettings,'Work');
  settings.entries={'my-project':{group:settings.groups[0],favorite:true,label:'Projekt',note:'Notiz'}};
  const rows=rowsFrom([{name:'my-project',agent:'codex',status:'running'}],settings);
  const groups=groupHierarchy(settings);
  assert.equal(rows[0].note,'Notiz');
  assert.equal(filterRows(rows,{kind:'all'},'notiz',groups).length,1);
  assert.equal(filterRows(rows,{kind:'group',group:groupIds.Web},'',groups).length,0);
});

function workWithInfra(){
  const root=createGroup(emptySettings,'Work');
  return createGroup(root,'Infra',root.groups[0]);
}

test('subgroups appear under their parents and are included in parent filters',()=>{
  const base=workWithInfra();
  const settings=createGroup(createGroup(base,'Containers',base.groups[1]),'Other');
  const [work,infra,containers,other]=settings.groups;
  settings.entries={'project-a':{group:containers},'project-b':{group:other}};
  const groups = groupHierarchy(settings);
  assert.deepEqual([...groups.keys()],[other,work,infra,containers]);
  assert.equal(groups.get(containers).path,'Work › Infra › Containers');
  const rows = rowsFrom([{name:'project-a'},{name:'project-b'}],settings);
  assert.deepEqual(filterRows(rows,{kind:'group',group:work},'infra',groups).map(row=>row.name),['project-a']);
  assert.deepEqual(filterRows(rows,{kind:'group',group:containers},'',groups).map(row=>row.name),['project-a']);
});

test('moving a sandbox changes only its group and can clear the assignment',()=>{
  const settings=workWithInfra();
  const [work,infra]=settings.groups;
  const entry = {group:work,favorite:true,label:'Projekt',note:'Notiz'};
  settings.entries={'project-a':entry};
  const moved = moveSandbox(settings,'project-a',infra);
  assert.deepEqual(moved.entries['project-a'],{...entry,group:infra});
  assert.equal(settings.entries['project-a'].group,work);
  assert.equal(moved.groupParents,settings.groupParents);
  assert.equal(moveSandbox(moved,'project-a','').entries['project-a'].group,'');
  assert.equal(moveSandbox(moved,'project-a','Missing'),moved);
  assert.equal(moveSandbox(moved,'project-a',infra),moved);
  assert.equal(moveSandbox(settings,'project-b',infra).entries['project-b'].group,infra);
});

test('list sections nest matching sandboxes under their ancestor groups',()=>{
  const settings=createGroup(workWithInfra(),'Empty');
  const [work,infra]=settings.groups;
  settings.entries={
    'project-a':{group:infra,favorite:true},'project-b':{group:work,favorite:false},
  };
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
  const filter = {kind:'group',group:infra};
  assert.deepEqual(groupSections(groups,filterRows(rows,filter,'',groups),filter,'').map(section=>section.name),['Infra']);
});

test('automatic selection visits nested groups before direct entries and skips collapsed branches',()=>{
  const base=workWithInfra();
  const settings=createGroup(createGroup(base,'Tools',base.groups[1]),'Empty');
  const [work,infra,tools]=settings.groups;
  settings.entries={'parent-app':{group:work},'child-app':{group:infra},'nested-app':{group:tools}};
  const rows=rowsFrom([{name:'parent-app'},{name:'child-app'},{name:'nested-app'}],settings);
  const sections=groupSections(groupHierarchy(settings),rows,{kind:'all'},'');
  assert.equal(firstVisibleSandbox(sections,{})?.name,'nested-app');
  assert.equal(firstVisibleSandbox(sections,{[tools]:true})?.name,'child-app');
  assert.equal(firstVisibleSandbox(sections,{[infra]:true})?.name,'parent-app');
  assert.equal(firstVisibleSandbox(sections,{[work]:true}),undefined);
});

test('automatic selection skips collapsed ungrouped rows and returns nothing for an empty list',()=>{
  const settings=fixtureData.responses.load_preferences;
  const groups=groupHierarchy(settings);
  const all={kind:'all'};
  const rows=filterRows(rowsFrom(fixtureData.responses.inventory,settings),all,'',groups);
  const sections=groupSections(groups,rows,all,'');
  assert.equal(firstVisibleSandbox(sections,{})?.name,'rust-lab');
  assert.equal(firstVisibleSandbox(sections,{'':true})?.name,'launcher-dev');
  assert.equal(firstVisibleSandbox([],{}),undefined);
});

test('deleting a group removes its whole branch and preserves sandbox metadata',()=>{
  const base=workWithInfra();
  const tools=createGroup(base,'Tools',base.groups[1]);
  const branches=createGroup(createGroup(tools,'Shell',tools.groups[2]),'Other');
  const settings=createGroup(branches,'Docs',branches.groups.at(-1));
  const [work,infra,,shell,other,docs]=settings.groups;
  const entry = {group:infra,label:'Projekt',favorite:true,note:'Notiz'};
  const nested = {...entry,group:shell};
  const untouched = {...entry,group:docs};
  settings.entries={'project-a':entry,'project-b':nested,'project-c':untouched};
  const next = deleteGroup(settings,infra);
  assert.deepEqual(next.groups,[work,other,docs]);
  assert.deepEqual(next.groupParents,{[docs]:other});
  assert.deepEqual(next.entries,{'project-a':{...entry,group:work},'project-b':{...nested,group:work},'project-c':untouched});
  assert.equal(settings.entries['project-a'].group,infra);

  const withoutRoot = deleteGroup(settings,work);
  assert.deepEqual(withoutRoot.groups,[other,docs]);
  assert.deepEqual(withoutRoot.groupParents,{[docs]:other});
  assert.equal(withoutRoot.entries['project-b'].group,'');
  assert.equal(deleteGroup(settings,'Missing'),settings);
});
