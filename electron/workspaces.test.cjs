'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {sessionKey}=require('./policy.cjs');
const model=import('../src/workspace-model.mjs');
test('legacy workspace migration preserves exact partition IDs, labels and hidden order',async()=>{
  const {migrateLegacyWorkspaces}=await model;
  const list=migrateLegacyWorkspaces(['Личное','Работа','old name','Работа'],['Работа']);
  assert.deepEqual(list,[{id:'Личное',label:'Личное',hidden:false},{id:'Работа',label:'Работа',hidden:true},{id:'old name',label:'old name',hidden:false}]);
  assert.equal(sessionKey('Gmail',list[0].id),sessionKey('Gmail','Личное'));
});
test('rename changes only a label and never the persistent partition key',async()=>{
  const {migrateLegacyWorkspaces,renameWorkspace,labelForWorkspace}=await model;
  const original=migrateLegacyWorkspaces(['Личное','Работа'],['Личное']);
  const renamed=renameWorkspace(original,'Личное','Дом');
  assert.equal(renamed[0].id,original[0].id);
  assert.equal(renamed[0].hidden,true);
  assert.equal(labelForWorkspace(renamed,'Личное'),'Дом');
  assert.equal(sessionKey('VK',renamed[0].id),sessionKey('VK',original[0].id));
  assert.equal(original[0].label,'Личное');
});
test('new workspace IDs are distinct from names; duplicate label and reserved names rejected',async()=>{
  const {migrateLegacyWorkspaces,renameWorkspace,createWorkspace,workspaceLabelError}=await model;
  let list=renameWorkspace(migrateLegacyWorkspaces(['Личное','Работа']),'Личное','Дом');
  list=createWorkspace(list,'ws-unique','Личное');
  assert.notEqual(sessionKey('VK',list[0].id),sessionKey('VK',list[2].id));
  assert.throws(()=>createWorkspace(list,'ws-other','дом'));
  assert.ok(workspaceLabelError('  ВСЕ ПРОСТРАНСТВА ',list));
  assert.throws(()=>createWorkspace(list,'ws-bad','bad\nname'));
});
test('reordering and copy names preserve identity, hidden flag and do not mutate inputs',async()=>{
  const {migrateLegacyWorkspaces,moveWorkspace,duplicateLabel}=await model;
  const original=migrateLegacyWorkspaces(['Личное','Работа','Работа (копия)'],['Работа']);
  const moved=moveWorkspace(original,'Работа',-1);
  assert.deepEqual(moved.map(x=>x.id),['Работа','Личное','Работа (копия)']);
  assert.equal(moved[0].hidden,true);
  assert.equal(original[0].id,'Личное');
  assert.equal(duplicateLabel(original,'Работа'),'Работа (копия 2)');
});
test('damaged labels do not discard valid existing workspace identities',async()=>{
  const {sanitizeWorkspaceDirectory}=await model;
  const list=sanitizeWorkspaceDirectory([null,{id:'Личное',label:null,hidden:true},{id:'Личное',label:'duplicate'},{id:'ws-aabbccdd',label:'Все пространства'},{id:''}]);
  assert.deepEqual(list,[{id:'Личное',label:'Личное',hidden:true},{id:'ws-aabbccdd',label:'Пространство aabbccdd',hidden:false}]);
});
