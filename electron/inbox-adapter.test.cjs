const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {parseInboxLabel,consistentCount,probeCode,canAcceptProbe}=require('./inbox-adapter.cjs');
test('only explicit numeric unread Inbox labels are accepted',()=>{
  for(const [label,expected] of [
    ['Inbox, 12 unread',12],['Входящие: 0 непрочитанных',0],
    ['Inbox 1,234 unread messages',1234],['3 unread',3],
    ['Входящие 3 непрочитанных писем',3],['Inbox',null],
    ['Inbox 99+ unread',null],['Read 123 messages',null],
    ['Inbox 2 unread - account@example.com',null],['Inbox 3 unread 4 messages',null],
  ])assert.equal(parseInboxLabel(label),expected,label);
});
test('probe reads aria-label only, returns a scalar and rejects contradictory values',()=>{
  const code=probeCode('Gmail');
  const run=labels=>vm.runInNewContext(code,{document:{querySelectorAll:selector=>{
    assert.match(selector,/a\[href\$="#inbox"\]/);
    return labels.map(label=>({getAttribute:attr=>{assert.equal(attr,'aria-label');return label;}}));
  }}});
  assert.equal(run(['Inbox, 2 unread','2 unread']),2);
  assert.equal(run(['Inbox, 2 unread','3 unread']),null);
  assert.equal(run(['Inbox, 0 unread']),0);
  assert.equal(run(['Inbox']),null);
  assert.equal(consistentCount([null,4,4]),4);
  assert.equal(probeCode('Telegram'),null);
  assert.equal(probeCode('Spotify'),null);
});
test('late, disabled and superseded probes cannot overwrite current page state',()=>{
  const a={current:'https://mail.google.com/',expected:'https://mail.google.com/',generation:2,expectedGeneration:2,enabled:true,loading:false,titleCount:null};
  assert.equal(canAcceptProbe(a),true);
  for(const changes of [{generation:3},{current:'https://accounts.google.com/'},{enabled:false},{loading:true},{titleCount:0},{expired:true}])assert.equal(canAcceptProbe({...a,...changes}),false);
});
