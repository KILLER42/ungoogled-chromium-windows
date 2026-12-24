import { h } from '../common/dom.js';
import { getDiag, clearDiag, clean } from '../common/diag.js';
import { ask, MUSIC_ID, SIDEBAR_ID } from '../common/friends.js';
import { MAIL } from '../common/api-config.js';
const app = document.getElementById('app'), S = window.DirectShortcuts;
const read = async (k, d) => ({ ...d, ...(await chrome.storage.local.get(k))[k] });
const patch = async (k, p) => chrome.storage.local.set({ [k]: { ...(await chrome.storage.local.get(k))[k], ...p } });
const check = (text, on, fn) => h('label.row', h('input', { type: 'checkbox', checked: on, onchange: e => fn(e.target.checked) }), text);
const pages = {
  async mail() {
    const s = await read('mail_settings', { enabled: true, sound: true, notification: true, folders: {} });
    const st = await chrome.runtime.sendMessage({ target: 'mail', q: 'state' }).catch(() => null) || { accounts: [] };
    const set = p => patch('mail_settings', p);
    return [h('section', h('h2', 'Почта Mail.ru'),
      check('Проверять почту (раз в минуту)', s.enabled, v => set({ enabled: v })), check('Звуковое оповещение о новых письмах', s.sound, v => set({ sound: v })),
      check('Показывать уведомления о новых письмах', s.notification, v => set({ notification: v }))),
    h('section', h('h2', 'Проверять новые письма в папках'),
      st.accounts.length ? st.accounts.map(a => {
        const chosen = () => { const boxes = [...div.querySelectorAll('input')], ids = boxes.filter(b => b.checked).map(b => b.value); s.folders = { ...s.folders, [a.email]: ids.length === boxes.length ? undefined : ids }; set({ folders: s.folders }); };
        const div = h('div.folders', a.folders.map(f => { const l = check(f.name, !s.folders[a.email] || s.folders[a.email].includes(f.id), chosen); l.firstChild.value = f.id; return l; }));
        return [h('h3', { style: 'text-transform:none' }, a.email), a.folders.length ? div : h('p.muted', 'Список папок получить не удалось' + (a.partial ? ': ' + a.partial : '') + '.')];
      }) : h('p.muted', st.status === 'noauth' ? 'Вы не вошли в почту. ' : 'Ящики пока не найдены. ', h('a', { href: MAIL.login, target: '_blank' }, 'Войти на e.mail.ru')))];
  },
  async shortcuts() {
    const note = h('p.muted');
    return [h('section', h('h2', 'Ярлыки на рабочий стол'), h('p', 'Перетащите значок отсюда прямо на рабочий стол — получится ярлык сразу на сайт, без рекламных переходов. Или нажмите «Скачать ярлык»: он сохранится в ZIP-архиве, потому что Chromium не разрешает расширениям сохранять файлы ярлыков напрямую.'), note,
      h('div.icons', Object.entries(S.list).map(([k, s]) => {
        const a = h('a', { href: s.url, title: 'Перетащите на рабочий стол', draggable: 'true', target: '_blank' }, h('img', { src: `../shortcuts/${k}.png`, alt: '', draggable: 'false' }), s.title);
        a.addEventListener('dragstart', e => { e.dataTransfer.effectAllowed = 'copyLink'; });
        return h('div.sc', a, h('small', s.url.replace(/^https:\/\/|\/$/g, '')), h('button', { onclick: async () => {
          note.textContent = await S.save(k).then(r => `Сохранено: ${r.file}. Откройте архив и перенесите ярлык на рабочий стол.`, e => 'Не удалось сохранить: ' + e.message);
        } }, 'Скачать ярлык'));
      })), h('h3', 'Все сразу, со значками как в Амиго (Windows)'), h('p.muted', 'Скачайте архив, распакуйте и запустите install.cmd: он создаст шесть ярлыков на рабочем столе. Это обычный текстовый файл, его можно открыть в Блокноте и проверить.'),
      h('button.primary', { onclick: async () => { note.textContent = await S.savePack().then(r => 'Сохранено: ' + r.file, e => 'Не удалось сохранить: ' + e.message); } }, 'Скачать pult-shortcuts.zip')),
    h('section', h('h2', 'Экран знакомства'), h('button', { onclick: () => { location.href = '../onboarding/index.html'; } }, 'Показать ещё раз'))];
  },
  async diag() {
    const rows = await getDiag(), out = h('div.tests');
    const line = (name, fn) => { const r = h('span.muted', 'не проверялось'); out.append(h('button', { onclick: async e => { e.target.disabled = true; r.className = 'muted'; r.textContent = 'проверяю…'; try { r.textContent = '✓ ' + await fn(); r.className = 'ok'; } catch (x) { r.textContent = '✗ ' + x.message; r.className = 'bad'; } e.target.disabled = false; } }, name), r); };
    line('Почта Mail.ru', async () => { const s = await chrome.runtime.sendMessage({ target: 'mail', q: 'check' }); if (s.status === 'noauth') throw new Error('сервер ответил, но вы не вошли в почту'); if (s.status !== 'ok') throw new Error(s.error || 'проверка выключена'); const bad = s.accounts.filter(a => a.partial); if (bad.length) throw new Error(`счётчик работает, папки и письма — нет (${bad[0].partial})`); return `ящиков: ${s.accounts.length}, непрочитанных: ${s.accounts.reduce((n, a) => n + a.count, 0)}`; });
    for (const [name, id] of [['Расширение «Музыка»', MUSIC_ID], ['Расширение «Боковая панель»', SIDEBAR_ID]]) line(name, async () => { const r = await ask(id, { cmd: 'ping' }); if (!r) throw new Error('не установлено или выключено'); return 'связь есть, версия ' + r.version; });
    const text = rows.slice().reverse().map(r => `${new Date(r.t).toLocaleTimeString()}  ${r.area}: ${r.text}${r.n ? ` (×${r.n})` : ''}`).join('\n');
    const copy = h('button', { onclick: async () => { await navigator.clipboard.writeText(`Пульт ${chrome.runtime.getManifest().version}, ${navigator.userAgent}\n` + clean([...out.children].map(x => x.textContent).join('\n')) + '\n\n' + text); copy.textContent = 'Скопировано'; } }, 'Скопировать журнал');
    return [h('section', h('h2', 'Проверка сервисов'), h('p.muted', 'Нажмите, чтобы проверить почту и связь с другими расширениями Амиго.'), out),
      h('section', h('h2', 'Журнал ошибок'), h('p.muted', 'Хранится в памяти до закрытия браузера и никуда не отправляется. Токены и ключи вырезаны, адреса почты сокращены.'),
        h('div.bar', copy, h('button', { onclick: async () => { await clearDiag(); show(); } }, 'Очистить'), h('button', { onclick: show }, 'Обновить')), h('pre', text || 'Ошибок не было.'))];
  }
};
async function show() {
  const id = pages[location.hash.slice(1)] ? location.hash.slice(1) : 'mail';
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + id));
  const kids = await pages[id](); app.replaceChildren(...kids);
}
addEventListener('hashchange', show); show();
