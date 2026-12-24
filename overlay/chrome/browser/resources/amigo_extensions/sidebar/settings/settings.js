import { h } from '../common/dom.js';
import { getDiag, clearDiag, diag, clean } from '../common/diag.js';
import { ask, MUSIC_ID } from '../common/friends.js';
import { OK, MM } from '../common/api-config.js';
const app = document.getElementById('app'), THEMES = { auto: 'Как в браузере', light: 'Светлая', dark: 'Тёмная' };
const read = async (k, d) => ({ ...d, ...(await chrome.storage.local.get(k))[k] });
const patch = async (k, p) => chrome.storage.local.set({ [k]: { ...(await chrome.storage.local.get(k))[k], ...p } });
const check = (text, on, fn) => h('label.row', h('input', { type: 'checkbox', checked: on, onchange: e => fn(e.target.checked) }), text);
const KEYS = { ok: ['Одноклассники', OK.keys, { client_id: 'ID приложения', public_key: 'Публичный ключ' }], mm: ['Мой Мир', MM.keys, { client_id: 'ID приложения', private_key: 'Приватный ключ', secret_key: 'Секретный ключ' }] };

const pages = {
  async social() {
    const s = await read('social_settings', { notify: true }); s.tabs = { vk: true, ok: true, mm: true, tw: true, chat: true, ...s.tabs };
    const own = await read('social_keys', {});
    return [h('section', h('h2', 'Боковая панель'), h('p.muted', 'Открывается нажатием на значок расширения. Сочетание клавиш назначается на chrome://extensions/shortcuts.'),
      Object.entries({ vk: 'ВКонтакте', ok: 'Одноклассники', mm: 'Мой Мир', tw: 'X (Twitter) — сам сайт x.com', chat: 'Сообщения' }).map(([id, t]) => check(t, s.tabs[id], v => { s.tabs[id] = v; patch('social_settings', { tabs: s.tabs }); })),
      check('Уведомлять о новых сообщениях, пока панель открыта', s.notify, v => patch('social_settings', { notify: v })),
      h('h3', 'Тема'), h('div.bar', Object.entries(THEMES).map(([k, t]) => h('button', { class: uiTheme.get() === k ? 'primary' : '', onclick: () => { uiTheme.set(k); show(); } }, t)))),
    h('section', h('h2', 'Ключи приложений'), h('p.muted', 'По умолчанию используются ключи, вшитые в Амиго в 2017 году. Если соцсеть их отозвала, зарегистрируйте своё приложение и впишите его ключи. Адреса возврата: ОК — ' + OK.redirect + ', Мой Мир — ' + MM.redirect),
      Object.entries(KEYS).map(([id, [title, def, fields]]) => {
        const inputs = Object.entries(fields).map(([k, label]) => [k, label, h('input', { type: /secret|private/.test(k) ? 'password' : 'text', autocomplete: 'off', value: own[id] && own[id][k] || '', placeholder: 'как в Амиго' + (/secret|private/.test(k) ? '' : ': ' + def[k]) })]);
        const btn = h('button', { onclick: async () => { own[id] = Object.fromEntries(inputs.map(([k, , i]) => [k, i.value.trim()])); await patch('social_keys', { [id]: own[id] }); await chrome.storage.local.remove('social_auth_' + id); btn.textContent = 'Сохранено — подключитесь заново'; } }, 'Сохранить');
        return h('details', h('summary', title), h('div.keys', { style: 'margin-top:10px' }, inputs.flatMap(([, l, i]) => [h('span', l), i])), btn);
      }))];
  },
  async diag() {
    const rows = await getDiag(), out = h('div.tests');
    const nets = (await Promise.all(['vk', 'ok', 'mm'].map(n => import(`../social/api/${n}.js`)))).map(m => m.default);
    const line = (name, fn) => { const r = h('span.muted', 'не проверялось'); out.append(h('button', { onclick: async e => { e.target.disabled = true; r.className = 'muted'; r.textContent = 'проверяю…'; try { r.textContent = '✓ ' + await fn(); r.className = 'ok'; } catch (x) { r.textContent = '✗ ' + x.message; r.className = 'bad'; } e.target.disabled = false; } }, name), r); };
    for (const a of nets) line(a.title, async () => {
      if (!await a.connected()) throw new Error('не подключено (сначала подключите в боковой панели)');
      const u = await a.me(), f = await a.feed(null), d = a.hasChat ? await a.dialogs() : null;
      diag(a.title, `проверка: профиль получен, записей в ленте ${f.items.length}` + (d ? `, диалогов ${d.length}` : ''), true);
      return `вход: ${u.name}; лента: ${f.items.length}` + (d ? `; диалоги: ${d.length}` : '');
    });
    for (const [name, id] of [['Расширение «Музыка»', MUSIC_ID]]) line(name, async () => { const r = await ask(id, { cmd: 'ping' }); if (!r) throw new Error('не установлено или выключено'); return 'связь есть, версия ' + r.version; });
    const text = rows.slice().reverse().map(r => `${new Date(r.t).toLocaleTimeString()}  ${r.area}: ${r.text}${r.n ? ` (×${r.n})` : ''}`).join('\n');
    const copy = h('button', { onclick: async () => { await navigator.clipboard.writeText(`${chrome.runtime.getManifest().name} ${chrome.runtime.getManifest().version}, ${navigator.userAgent}\n` + clean([...out.children].map(x => x.textContent).join('\n')) + '\n\n' + text); copy.textContent = 'Скопировано'; } }, 'Скопировать журнал');
    return [h('section', h('h2', 'Проверка сервисов'), h('p.muted', 'ОК и Мой Мир работают через адреса 2017 года, часть из них могла измениться. Нажмите на сервис, чтобы проверить его.'), out),
      h('section', h('h2', 'Журнал ошибок'), h('p.muted', 'Хранится в памяти до закрытия браузера и никуда не отправляется. Токены и ключи вырезаны.'),
        h('div.bar', copy, h('button', { onclick: async () => { await clearDiag(); show(); } }, 'Очистить'), h('button', { onclick: show }, 'Обновить')), h('pre', text || 'Ошибок не было.'))];
  }
};
async function show() {
  const id = pages[location.hash.slice(1)] ? location.hash.slice(1) : 'social';
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + id));
  const kids = await pages[id](); app.replaceChildren(...kids);
}
addEventListener('hashchange', show); show();
