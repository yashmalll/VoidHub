'use strict';
const { createHash } = require('node:crypto');
const services = Object.freeze({
  Telegram: { url: 'https://web.telegram.org/', hosts: ['web.telegram.org'] },
  Gmail: { url: 'https://mail.google.com/', hosts: ['mail.google.com', 'accounts.google.com'] },
  Discord: { url: 'https://discord.com/app', hosts: ['discord.com'] },
  WhatsApp: { url: 'https://web.whatsapp.com/', hosts: ['web.whatsapp.com'] },
  VK: { url: 'https://vk.com/im', hosts: ['vk.com', 'vk.ru', 'id.vk.com', 'id.vk.ru'] },
  'Яндекс': { url: 'https://ya.ru/', hosts: ['ya.ru','yandex.ru','www.yandex.ru','passport.yandex.ru'] },
  Spotify: { url: 'https://open.spotify.com/', hosts: ['open.spotify.com','accounts.spotify.com'] },
  'Яндекс Музыка': { url: 'https://music.yandex.ru/', hosts: ['music.yandex.ru','passport.yandex.ru','passport.yandex.com'] },
  'Яндекс Почта': { url: 'https://mail.yandex.ru/', hosts: ['mail.yandex.ru', 'mail.yandex.com', 'passport.yandex.ru', 'passport.yandex.com'] },
});
function isService(value) { return typeof value === 'string' && Object.hasOwn(services, value); }
function validateSpace(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 120 || !value.trim()) throw new Error('Invalid workspace');
  return value;
}
function sessionKey(service, space) {
  if (!isService(service)) throw new Error('Unsupported service');
  return 'persist:void-' + createHash('sha256').update(JSON.stringify([service, validateSpace(space)])).digest('hex');
}
function allowedURL(service, value) {
  if (!isService(service) || typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && (url.port === '' || url.port === '443') && services[service].hosts.includes(url.hostname);
  } catch { return false; }
}
function navigationTarget(service, history, direction) {
  if(direction!=='back'&&direction!=='forward')throw new Error('Invalid navigation direction');
  const step=direction==='back'?-1:1;
  if(!history.canGoToOffset(step))return null;
  const entry=history.getEntryAtIndex(history.getActiveIndex()+step);
  return entry&&allowedURL(service,entry.url)?step:null;
}
function clampBounds(rect, windowBounds) {
  if (!rect || !['x','y','width','height'].every(k => Number.isFinite(rect[k]))) throw new Error('Invalid view bounds');
  const x = Math.min(windowBounds.width, Math.max(0, Math.round(rect.x)));
  const y = Math.min(windowBounds.height, Math.max(0, Math.round(rect.y)));
  return {x, y, width: Math.max(0, Math.min(windowBounds.width - x, Math.round(rect.width))), height: Math.max(0, Math.min(windowBounds.height - y, Math.round(rect.height)))};
}
module.exports = { services, isService, validateSpace, sessionKey, allowedURL, navigationTarget, clampBounds };
