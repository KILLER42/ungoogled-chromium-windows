// Сетевые правила Пульта. Реклама и счётчики VK/Mail.ru блокируются всегда; фоновые запросы
// (вне вкладок) разрешены только к адресам почты. Новая вкладка — погода, курсы, иконки сайтов — не затрагивается.
import { MODULE_DOMAINS } from './api-config.js';
const AD_DOMAINS = ['ad.mail.ru', 'r.mail.ru', 'top-fwz1.mail.ru', 'ads.vk.com', 'ad.vk.com', 'ads.vk.ru', 'ad.vk.ru', 'adv.vk.com', 'adv.vk.ru', 'stats.vk-portal.net', 'mc.yandex.ru', 'privacy-cs.mail.ru'];
const me = { initiatorDomains: [chrome.runtime.id] }, bg = { ...me, tabIds: [chrome.tabs.TAB_ID_NONE] };
const rules = [
  { id: 1, priority: 100, action: { type: 'block' }, condition: { ...me, requestDomains: AD_DOMAINS } },
  { id: 2, priority: 1, action: { type: 'block' }, condition: { ...bg, regexFilter: '^https?://', resourceTypes: ['xmlhttprequest', 'media', 'other', 'websocket'] } },
  { id: 3, priority: 2, action: { type: 'allow' }, condition: { ...bg, requestDomains: MODULE_DOMAINS } }
];
(async () => {
  const old = await chrome.declarativeNetRequest.getSessionRules();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [...new Set([...old, ...rules].map(r => r.id))], addRules: rules });
})().catch(e => console.warn('rules', e.message));
