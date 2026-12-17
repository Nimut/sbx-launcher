import test from 'node:test';
import assert from 'node:assert/strict';
import {failure,keepFailureOrder} from '../models/feedback.ts';
import {buildNotices} from '../models/notices.ts';

function sources(){
  return {
    availability:'available',selectedSandbox:'api',editingDisabled:false,
    preferences:{loaded:true,busy:false},
    inventory:{loaded:true,refreshing:false,missingSandboxErrors:new Map()},
    theme:{errors:[]},columns:{},move:{},launches:[],clipboardError:null,
    groupCreation:{canSave:true},groupDeletion:{errors:new Map()},organization:{errors:new Map()},
  };
}

const ids=notices=>notices.map(notice=>notice.id);

test('each active error has one location and keeps its ID when the selection changes',()=>{
  const state=sources();
  state.groupCreation.error=failure('group-create');
  state.organization.errors.set('api',failure('organization'));
  state.launches.push({error:{...failure('terminal'),sandbox:'api',commandKind:'start'}});
  state.clipboardError={...failure('clipboard'),sandbox:'api',commandKind:'shell'};
  state.inventory.missingSandboxErrors.set('web',failure('sandbox-missing'));

  const local=buildNotices(state);
  assert.deepEqual(ids(local.all),['sandbox-missing-feedback-web','clipboard-feedback','launch-feedback','organization-feedback-api','group-create-feedback']);
  assert.deepEqual(ids(local.main),['sandbox-missing-feedback-web']);
  assert.deepEqual(ids(local.sidebar),['group-create-feedback']);
  assert.deepEqual(ids(local.launch),['launch-feedback']);
  assert.equal(local.clipboard.error,state.clipboardError);
  assert.equal(local.organization.error,state.organization.errors.get('api'));

  const originalTitle=local.clipboard.error.title;
  const other=buildNotices({...state,selectedSandbox:'web'});
  assert.deepEqual(ids(other.all),ids(local.all));
  assert.deepEqual(ids(other.main),['clipboard-feedback','launch-feedback','organization-feedback-api']);
  assert.deepEqual(ids(other.launch),['sandbox-missing-feedback-web']);
  assert.equal(other.clipboard,undefined);
  assert.equal(other.organization,undefined);
  assert.match(other.main[0].error.title,/api .*Shell-Befehl/);
  assert.equal(buildNotices(state).clipboard.error.title,originalTitle);
});

test('a repeated launch failure keeps its position and clearing it leaves the other errors intact',()=>{
  const state=sources();
  const terminal={error:{...failure('terminal'),sandbox:'api',commandKind:'start'}};
  state.launches.push(terminal,{error:{...failure('shell'),sandbox:'api',commandKind:'shell'}});
  state.inventory.missingSandboxErrors.set('api',failure('sandbox-missing'));
  terminal.error={...keepFailureOrder(failure('terminal'),terminal.error),sandbox:'api',commandKind:'start'};
  const {launch}=buildNotices(state);
  assert.deepEqual(ids(launch),['sandbox-missing-feedback-api','shell-feedback','launch-feedback']);
  assert.deepEqual(launch.map(notice=>notice.disabled),[false,true,true]);
  terminal.error=null;
  assert.deepEqual(ids(buildNotices(state).launch),['sandbox-missing-feedback-api','shell-feedback']);
});

test('group and organization retries stay bound to the original group or sandbox',()=>{
  const state=sources();
  const retries=[];
  state.groupDeletion.errors.set('parent',failure('group-delete'));
  state.groupDeletion.errors.set('child',failure('group-delete'));
  state.groupDeletion.retry=id=>retries.push(id);
  state.organization.errors.set('web',failure('organization'));
  state.organization.save=name=>retries.push(name);
  const notices=buildNotices(state);
  notices.sidebar[0].onRetry();
  notices.main[0].onRetry();
  notices.sidebar[1].onRetry();
  assert.deepEqual(retries,['child','web','parent']);
  assert.ok(buildNotices({...state,editingDisabled:true}).all.every(notice=>notice.disabled));
});

test('group errors stay in the sidebar even when the inventory is blocked and name conflicts have no retry',()=>{
  const state=sources();
  state.groupDeletion.errors.set('web',failure('group-delete'));
  state.groupCreation={error:failure('group-name'),nameConflict:true,canSave:false,save:()=>assert.fail()};
  const notices=buildNotices({...state,availability:'suspended',editingDisabled:true});
  assert.deepEqual(ids(notices.sidebar),['group-create-feedback','group-delete-feedback-web']);
  assert.deepEqual(notices.main,[]);
  assert.equal(notices.sidebar[0].onRetry,undefined);
  assert.equal(notices.sidebar[1].disabled,true);
});

test('a shared preferences read error suppresses duplicate layout and theme errors only while active',()=>{
  const state=sources();
  const cause={code:'PREFERENCES_READ'};
  state.preferences.error=failure('preferences',cause);
  state.columns.error=failure('columns',cause);
  state.theme.errors=[failure('theme',cause),failure('window')];
  assert.deepEqual(ids(buildNotices(state).main),['window-feedback','preferences-feedback']);
  state.preferences.error=null;
  assert.deepEqual(ids(buildNotices(state).main),['window-feedback','theme-feedback','columns-feedback']);
});
