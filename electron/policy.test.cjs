const test = require('node:test');
const assert = require('node:assert/strict');
const { sessionKey, allowedURL, clampBounds } = require('./policy.cjs');
test('sessions are separated by service and workspace', () => {
  assert.notEqual(sessionKey('Telegram','Работа'),sessionKey('Telegram','Личное'));
  assert.notEqual(sessionKey('Telegram','Работа'),sessionKey('Gmail','Работа'));
  assert.equal(sessionKey('Telegram','Работа'),sessionKey('Telegram','Работа'));
  assert.throws(() => sessionKey('__proto__','Работа'));
  assert.throws(() => sessionKey('Telegram',''));
});
test('navigation only accepts HTTPS official hosts', () => {
  assert.equal(allowedURL('Gmail','https://accounts.google.com/signin'),true);
  assert.equal(allowedURL('Discord','https://discord.com/app'),true);
  for(const url of ['http://discord.com','https://discord.com.evil.example','https://user@discord.com','https://discord.com:444','file:///etc/passwd','javascript:alert(1)','https://example.com']) assert.equal(allowedURL('Discord',url),false,url);
});
test('native bounds cannot escape window', () => {
  assert.deepEqual(clampBounds({x:100,y:50,width:900,height:999},{width:500,height:300}),{x:100,y:50,width:400,height:250});
  assert.deepEqual(clampBounds({x:-10,y:999,width:100,height:10},{width:500,height:300}),{x:0,y:300,width:100,height:0});
  assert.throws(()=>clampBounds({x:NaN,y:0,width:1,height:1},{width:5,height:5}));
});

test('history navigation stays on allowlisted origins',()=>{
  const {navigationTarget}=require('./policy.cjs');
  const entries=[{url:'https://ya.ru/'},{url:'https://ya.ru/search/?text=fixture'},{url:'https://external.example/'}];
  const history={canGoToOffset:step=>1+step>=0&&1+step<entries.length,getEntryAtIndex:i=>entries[i],getActiveIndex:()=>1};
  assert.equal(navigationTarget('Яндекс',history,'back'),-1);
  assert.equal(navigationTarget('Яндекс',history,'forward'),null);
  assert.throws(()=>navigationTarget('Яндекс',history,'arbitrary'));
});
