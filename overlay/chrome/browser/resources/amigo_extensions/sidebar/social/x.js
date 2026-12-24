// Вкладка X: настоящий сайт x.com в боковой панели. Вход общий с браузером.
// X запрещает показ внутри чужих страниц; запрет снимается только для этой панели (sessionRules ниже),
// обычные вкладки не затрагиваются. Правила живут до закрытия браузера, поэтому панель ставит их сама.
import { h, openTab } from '../common/dom.js';
const HOME = 'https://x.com/home', LOGIN = 'https://x.com/i/flow/login', DOMAINS = ['x.com', 'twitter.com'];
const NOTAB = chrome.tabs.TAB_ID_NONE;   // у страницы в боковой панели нет вкладки

async function allowFrame() {
  const action = { type: 'modifyHeaders', responseHeaders: ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only'].map(header => ({ header, operation: 'remove' })) };
  const base = { requestDomains: DOMAINS, resourceTypes: ['sub_frame'] };
  const addRules = [
    { id: 1, priority: 10, action, condition: { ...base, initiatorDomains: [chrome.runtime.id] } },   // первая загрузка
    { id: 2, priority: 10, action, condition: { ...base, tabIds: [NOTAB] } },                         // переходы внутри панели
    // страницу может запрашивать фоновый скрипт X (service worker): для браузера это уже не фрейм. Здесь снимается только
    // запрет показа, остальная защита сайта остаётся: тот же скрипт обслуживает и обычные вкладки
    { id: 4, priority: 10, action: { type: 'modifyHeaders', responseHeaders: [{ header: 'x-frame-options', operation: 'remove' }] }, condition: { requestDomains: DOMAINS, resourceTypes: ['xmlhttprequest', 'other'], tabIds: [NOTAB] } }
  ];
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: addRules.map(r => r.id), addRules });
}
// X сверяет заголовок x-csrf-token с cookie ct0, но внутри панели браузер скрывает эту cookie от скриптов сайта
// (SameSite=Lax). Подставляем её значение в запросы самого x.com; на запросы других сайтов правило не действует.
async function csrf() {
  const c = await chrome.cookies.get({ url: 'https://x.com/', name: 'ct0' });
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [3], addRules: c ? [{ id: 3, priority: 10, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'x-csrf-token', operation: 'set', value: c.value }] },
    condition: { initiatorDomains: ['x.com'], requestDomains: ['x.com'], resourceTypes: ['xmlhttprequest'], tabIds: [NOTAB] } }] : [] });
}
export class XPane {
  constructor() { this.embed = true; this.el = h('section.layout-block.pane.net-x'); }
  async show() {
    if (this.started) return; this.started = true;
    // без allow-top-navigation: сайт не может увести саму панель на другую страницу
    this.frame = h('iframe.site', { title: 'X', sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-storage-access-by-user-activation', allow: 'autoplay; fullscreen; clipboard-write; encrypted-media; picture-in-picture' });
    this.fail = h('div.state', { hidden: true }, h('p', 'X не открылся в панели: браузер хранит его страницу с запретом показа.'),
      h('button.btn', { onclick: () => this.repair(true) }, 'Сбросить и открыть'), h('p', 'Сбросится только фоновый скрипт X: вход сохранится, но push-уведомления X, если они включены, придётся включить снова.'));
    chrome.runtime.onMessage.addListener(m => { if (m && m.target === 'x-pane') { clearTimeout(this.timer); this.alive = true; this.tried = false; this.state(true); } });
    this.frame.addEventListener('load', () => { clearTimeout(this.timer); this.timer = setTimeout(() => { if (this.alive) this.alive = false; else this.tried ? this.state(false) : this.repair(false); }, 700); });
    const sync = () => csrf().catch(e => console.warn('X', e.message));
    chrome.cookies.onChanged.addListener(({ cookie, removed, cause }) => { if (cookie.name === 'ct0' && /(^|\.)x\.com$/.test(cookie.domain) && !(removed && cause === 'overwrite')) sync(); });
    await allowFrame().catch(e => console.warn('X', e.message)); await sync();
    this.load();
    // рамка вставляется уже с адресом: у пустой Chrome пишет в ошибки расширения предупреждение о sandbox
    this.el.replaceChildren(this.fail, this.frame, h('div.toolbar', h('button', { onclick: () => openTab(HOME) }, 'Открыть во вкладке ›'),
      h('button', { title: 'Войти в X в обычной вкладке, затем нажать ⟳', onclick: () => openTab(LOGIN) }, 'Войти'),
      h('button', { title: 'Если сайт не открылся в панели', onclick: () => chrome.windows.create({ url: HOME, type: 'popup', width: 430, height: 760 }) }, 'В окне'),
      h('button', { title: 'На главную X', onclick: () => { this.tried = false; this.load(); } }, '⟳')));
  }
  load() { this.alive = false; this.state(true); this.frame.src = HOME; }
  state(ok) { this.fail.hidden = ok; this.frame.hidden = !ok; }
  // X сохраняет свою страницу в кэше вместе с запретом показа. Сначала чистим только кэш X, по кнопке — и его фоновый скрипт.
  async repair(full) {
    this.tried = true;
    await chrome.browsingData.remove({ origins: ['https://x.com'] }, { cacheStorage: true, ...(full && { serviceWorkers: true }) }).catch(e => console.warn('X', e.message));
    this.load();
  }
}
