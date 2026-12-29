'use strict';
// Experimental fallback, deliberately limited to an explicitly labelled Inbox link.
// Only a number is returned from the isolated renderer world. No text, DOM dumps,
// clicks, requests, storage, account names, passwords or message content.
const selectors = Object.freeze({
  Gmail: 'a[href$="#inbox"][aria-label],a[href$="#inbox"] [aria-label]',
  'Яндекс Почта': 'a[href$="#inbox"][aria-label],a[href$="#inbox"] [aria-label],a[href$="/inbox"][aria-label]',
});
function parseInboxLabel(input) {
  if(typeof input!=='string'||input.length>100)return null;
  const text=input.trim().replace(/[\u00a0\u202f]/g,' ');
  const number='(\\d{1,3}(?:[ ,]\\d{3})+|\\d{1,7})';
  const after=new RegExp('^(?:Inbox|Входящие)[ ,:—-]+'+number+'\\s+(?:unread(?: messages?)?|непрочитан(?:ное письмо|ных писем|ных|ное|ных сообщения|ное сообщение))$','i');
  const before=new RegExp('^'+number+'\\s+(?:unread(?: messages?)?|непрочитан(?:ное письмо|ных писем|ных|ное|ных сообщения|ное сообщение))$','i');
  const match=after.exec(text)||before.exec(text);
  if(!match)return null;
  const n=Number(match[1].replace(/[ ,]/g,''));
  return Number.isSafeInteger(n)&&n>=0&&n<=9999999?n:null;
}
function consistentCount(values){
  const valid=values.filter(n=>Number.isSafeInteger(n)&&n>=0&&n<=9999999);
  return valid.length&&valid.every(n=>n===valid[0])?valid[0]:null;
}
function probeCode(service){
  if(!Object.hasOwn(selectors,service))return null;
  return `(()=>{const parse=(${parseInboxLabel.toString()});const consistent=(${consistentCount.toString()});const nodes=Array.from(document.querySelectorAll(${JSON.stringify(selectors[service])})).slice(0,12);return consistent(nodes.map(n=>parse(n.getAttribute('aria-label'))));})()`;
}
function canAcceptProbe({current,expected,generation,expectedGeneration,enabled,loading,titleCount,expired=false}){
  return enabled&&!expired&&current===expected&&generation===expectedGeneration&&!loading&&titleCount===null;
}
module.exports={parseInboxLabel,consistentCount,probeCode,canAcceptProbe};
