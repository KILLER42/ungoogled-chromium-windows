// Боковая панель Амиго: нажатие на значок, сетевые правила, уведомления, связь с Пультом.
import { DOMAINS, AD_DOMAINS } from './common/api-config.js';
import { listen } from './common/friends.js';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(e => console.warn('sidePanel', e.message));

// Сетевые правила действуют только на запросы самого расширения.
// ВКонтакте принимает запросы только с Origin своего сайта; реклама и счётчики блокируются всегда,
// остальное (кроме картинок) разрешено лишь к доменам из common/api-config.js.
async function installRules() {
  const me = { initiatorDomains: [chrome.runtime.id] }, rules = [];
  const add = (priority, action, condition) => rules.push({ id: rules.length + 1, priority, action, condition: { ...condition, ...me } });
  for (const d of ['vk.ru', 'vk.com']) for (const u of [`login.${d}/?act=web_token`, `api.${d}/method/`])
    add(10, { type: 'modifyHeaders', requestHeaders: [{ header: 'origin', operation: 'set', value: `https://${d}/` }] }, { urlFilter: '|https://' + u });
  add(100, { type: 'block' }, { requestDomains: AD_DOMAINS });
  add(1, { type: 'block' }, { regexFilter: '^https?://', resourceTypes: ['xmlhttprequest', 'media', 'other', 'websocket'] });
  add(2, { type: 'allow' }, { requestDomains: DOMAINS });
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: rules.map(r => r.id), addRules: rules });
}
chrome.runtime.onInstalled.addListener(() => { installRules().catch(e => console.warn('rules', e.message)); });

chrome.notifications.onClicked.addListener(id => {
  if (!id.startsWith('chat|')) return;
  chrome.notifications.clear(id);
  chrome.tabs.create({ url: id.split('|')[1] === 'mm' ? 'https://my.mail.ru/my/messages' : 'https://vk.com/im' });
});

// Проверка связи и общая тема с Пультом
listen();
chrome.storage.local.remove(['pult_id', 'social_auth_tw', 'x_fields']);
