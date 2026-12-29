'use strict';
// Counts are hints exposed by the service itself, never message bodies.
// No recognizable indicator is UNKNOWN, not zero.
const countPattern = '(\\d{1,3}(?:[ ,\\u00a0\\u202f]\\d{3})+|\\d{1,7})';
const names = {
  Telegram: 'Telegram(?: Web)?',
  Gmail: '(?:Inbox|Входящие)',
  Discord: 'Discord',
  WhatsApp: 'WhatsApp',
  VK: '(?:VK|ВКонтакте|Мессенджер)',
  'Яндекс Почта': '(?:Яндекс[ .-]*Почта|Yandex Mail|Входящие|Inbox)',
};
const contentHosts = {
  Telegram: ['web.telegram.org'], Gmail: ['mail.google.com'],
  Discord: ['discord.com'], WhatsApp: ['web.whatsapp.com'],
  VK: ['vk.com','vk.ru'], 'Яндекс Почта': ['mail.yandex.ru','mail.yandex.com'],
};
function supportsUnread(service){return Object.hasOwn(names,service);}
function contentURL(service, value) {
  if (!Object.hasOwn(contentHosts, service)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      (!url.port || url.port === '443') && !!contentHosts[service]?.includes(url.hostname) &&
      !/^\/(?:login|signin|auth)(?:\/|$)/i.test(url.pathname);
  } catch { return false; }
}
function parseTitle(service, title) {
  if (!Object.hasOwn(names, service) || typeof title !== 'string' || title.length > 1024) return null;
  const name = names[service];
  const prefix = new RegExp('^\\s*\\('+countPattern+'\\)\\s*'+name+'(?:\\s*[-–—|:]|\\s*$)', 'i');
  const suffix = new RegExp('^\\s*'+name+'\\s*\\('+countPattern+'\\)(?:\\s*[-–—|:]|\\s*$)', 'i');
  const match = title.match(prefix) || title.match(suffix);
  if (!match) return null;
  const count = Number(match[1].replace(/[ ,\u00a0\u202f]/g,''));
  return Number.isSafeInteger(count) && count >= 0 && count <= 9999999 ? count : null;
}
function idleLimit(mode) {
  return mode === 'Eco' ? 2 * 60_000 : mode === 'Balanced' ? 15 * 60_000 : Infinity;
}
function shouldUnload({mode, enabled, active, loading, audible, pinned, lastUsed, now}) {
  return enabled && !active && !loading && !audible && !pinned && now - lastUsed >= idleLimit(mode);
}
function increased(previous, current) {
  return Number.isSafeInteger(previous) && Number.isSafeInteger(current) && current > previous;
}
module.exports = { supportsUnread, contentURL, parseTitle, idleLimit, shouldUnload, increased };
