import test from 'node:test';
import assert from 'node:assert/strict';
import {command,validName,filterRows,groupHierarchy,rowsFrom,emptySettings} from '../models/sandbox.ts';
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
