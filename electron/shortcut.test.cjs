'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {quickShortcut}=require('./shortcut.cjs');
test('quick launcher shortcut is restricted to Ctrl/Command+Shift+K key-down',()=>{
  const base={type:'keyDown',key:'K',code:'KeyK',control:true,shift:true,alt:false};
  assert.equal(quickShortcut(base),true);
  assert.equal(quickShortcut({...base,control:false,meta:true,key:'Л'}),true);
  for(const change of [{type:'keyUp'},{shift:false},{control:false,meta:false},{alt:true},{key:'j',code:'KeyJ'}])assert.equal(!!quickShortcut({...base,...change}),false);
});
