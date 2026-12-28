const test = require('node:test');
const assert = require('node:assert/strict');
const {contentURL,parseTitle,shouldUnload,increased}=require('./activity.cjs');
const {allowedURL,sessionKey}=require('./policy.cjs');
test('recognizes explicit title badges without inventing counts',()=>{
  for(const [service,title,n] of [
    ['Telegram','(12) Telegram Web',12],['Gmail','Inbox (1,234) - Gmail',1234],
    ['Gmail','Входящие (0) — Gmail',0],['Discord','(4) Discord',4],
    ['WhatsApp','(2) WhatsApp',2],['VK','(7) ВКонтакте',7],
    ['Яндекс Почта','Входящие (32) — Яндекс Почта',32],
    ['Telegram','Telegram Web',null],['Gmail','Project (123) - Gmail',null],
    ['Discord','(2) unrelated',null],['VK','Вход',null],
    ['WhatsApp','(99+) WhatsApp',null],['__proto__','(3) Object',null]
  ]) assert.equal(parseTitle(service,title),n,service+' '+title);
});
test('auth and untrusted origins do not produce activity',()=>{
  assert.equal(contentURL('Gmail','https://accounts.google.com/signin'),false);
  assert.equal(contentURL('VK','https://id.vk.com/'),false);
  assert.equal(contentURL('Яндекс Почта','https://passport.yandex.ru/auth'),false);
  assert.equal(contentURL('VK','https://vk.com.evil.example/'),false);
  assert.equal(contentURL('Telegram','https://web.telegram.org/k/'),true);
  assert.equal(allowedURL('VK','https://id.vk.com/'),true);
  assert.equal(allowedURL('Яндекс Почта','https://passport.yandex.ru/auth'),true);
  assert.equal(allowedURL('Яндекс Почта','https://passport.yandex.ru.evil.example/'),false);
  assert.notEqual(sessionKey('VK','Работа'),sessionKey('VK','Личное'));
});
test('notification only for increases from known baselines',()=>{
  assert.equal(increased(null,4),false);
  assert.equal(increased(2,2),false);
  assert.equal(increased(2,0),false);
  assert.equal(increased(0,2),true);
});
test('automatic eviction is opt-in and protects active, loading and audio views',()=>{
  const base={mode:'Eco',enabled:true,active:false,loading:false,audible:false,lastUsed:0,now:120000};
  assert.equal(shouldUnload(base),true);
  for(const flags of [{enabled:false},{active:true},{loading:true},{audible:true},{pinned:true},{now:119999},{mode:'Balanced'},{mode:'Performance'}])
    assert.equal(shouldUnload({...base,...flags}),false);
  assert.equal(shouldUnload({...base,mode:'Balanced',now:900000}),true);
});

test('search and music have allowlisted origins but no unread adapter',()=>{
  for(const [service,url] of [['Яндекс','https://ya.ru/'],['Spotify','https://open.spotify.com/'],['Яндекс Музыка','https://music.yandex.ru/']]){
    assert.equal(allowedURL(service,url),true);
    assert.equal(contentURL(service,url),false);
    assert.equal(parseTitle(service,'(5) '+service),null);
    assert.equal(allowedURL(service,'https://evil.example/'),false);
  }
  assert.equal(allowedURL('Spotify','https://accounts.spotify.com/login'),true);
});
