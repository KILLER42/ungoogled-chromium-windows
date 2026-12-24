// Почта Mail.ru: по cookie браузера, без счётчиков и referer-меток.
// Список ящиков — как в Амиго; токен, папки и письма — по действующему веб-API e.mail.ru.
import { MAIL } from '../common/api-config.js';
import { requestJson, diag } from '../common/diag.js';

const EXCLUDED = ['950', '500000', '500001', '500002'];     // спам, отправленные, черновики, корзина
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unhtml = s => { s = String(s || ''); for (let i = 0; i < 2; i++) s = s.replace(/&(?:#(\d+)|(\w+));/g, (m, n, w) => n ? String.fromCodePoint(Math.min(+n, 0x10ffff)) : entities[w] || m); return s; };
const get = (url, params) => requestJson('Почта', url + '?' + new URLSearchParams(params), { credentials: 'include', cache: 'no-store' });

export async function getAccounts() {
  let err = null;
  for (const url of MAIL.accounts) {
    try {
      const { json } = await get(url, { mac: 1 });
      if (json.status === 'noauth') return { noauth: true };
      const d = json.data;
      if (json.status !== 'ok' || !d || !d.email) { diag('Почта', `${url}: неизвестный ответ ${JSON.stringify(json).slice(0, 300)}`); err = new Error('неизвестный формат ответа'); continue; }
      const list = Array.isArray(d.list) && d.list.length ? d.list.map(x => typeof x === 'string' ? x : x && x.email).filter(Boolean) : [d.email];
      return { current: d.email, emails: list, count: Number(d.mail_cnt) || 0 };
    } catch (e) { err = e; }
  }
  throw err;
}

// Запрос к API почты. «nosdc» — нет cookie почты: auth.mail.ru выдаёт её и возвращает на тот же адрес.
async function api(base, path, params) {
  const url = base + '/api/v1/' + path;
  let { json } = await get(url, params);
  if (Number(json.status) === 403 && json.body === 'nosdc') ({ json } = await get(MAIL.sdc, { from: url + '?' + new URLSearchParams(params) }));
  if (Number(json.status) === 200) return json.body;
  diag('Почта', `${base} (${path}): ${JSON.stringify(json).slice(0, 300)}`);
  const why = json.body === 'user' ? 'нет входа в этот ящик' : `код ${json.status}` + (typeof json.body === 'string' ? ' ' + json.body : '');
  throw Object.assign(new Error(why), { badToken: json.body === 'token' });
}

// токены живут в памяти браузера; отклонённый токен запрашивается заново один раз
async function token(base, email, renew) {
  const key = 'mail_token|' + base + '|' + email, saved = (await chrome.storage.session.get(key))[key];
  if (saved && !renew) return saved;
  const body = await api(base, 'tokens', { email, 'x-email': email });
  if (!body || typeof body.token !== 'string') throw new Error('сервер не выдал токен');
  await chrome.storage.session.set({ [key]: body.token });
  return body.token;
}
async function withToken(base, path, email, params) {
  const run = async renew => api(base, path, { email, 'x-email': email, token: await token(base, email, renew), last_modified: 0, ...params });
  try { return await run(false); } catch (e) { if (!e.badToken) throw e; return run(true); }
}

let goodBase = null;     // адрес, который ответил, пробуется первым
export async function getMailbox(email) {
  let err = null;
  const bases = goodBase ? [goodBase, ...MAIL.bases.filter(b => b !== goodBase)] : MAIL.bases;
  for (const base of bases) {
    try {
      const body = await withToken(base, 'folders', email, { limit: 100 });
      const list = Array.isArray(body) ? body : body && (Array.isArray(body.folders) ? body.folders : Object.values(body));
      if (!list || !list.length || list.some(x => !x || x.id === undefined)) { diag('Почта', `${base} (folders): неизвестный ответ, поля: ${Object.keys(body || {}).slice(0, 20).join(', ')}`); throw new Error('неизвестный формат папок'); }
      const folders = list.map(x => ({ id: String(x.id), name: unhtml(x.name) || 'Папка ' + x.id, unread: Number(x.messages_unread) || 0, type: x.type }))
        .filter(x => !EXCLUDED.includes(x.id) && !['spam', 'trash', 'sent', 'drafts'].includes(x.type)).map(({ type, ...x }) => x);
      let messages = [];
      try {
        const m = await withToken(base, 'messages/status/unread', email, { limit: 50 });
        const rows = Array.isArray(m) ? m : m && m.messages;
        if (Array.isArray(rows)) messages = rows.map(message);
        else diag('Почта', `${base} (письма): неизвестный ответ, поля: ${Object.keys(m || {}).slice(0, 20).join(', ')}`);
      } catch (e) { /* записано в журнал: счётчик работает и без списка писем */ }
      goodBase = base;
      return { folders, messages };
    } catch (e) { err = e; }
  }
  throw err;
}
function message(m) {
  const from = m.correspondents && m.correspondents.from && m.correspondents.from[0] || {};
  return { id: String(m.id), date: Number(m.date) * 1000 || 0, folder: String(m.folder ?? m.fid ?? 0), from: unhtml(from.name || from.email || 'Без отправителя'), subject: unhtml(m.subject) || 'Без темы', snippet: unhtml(m.snippet).slice(0, 160) };
}
export const switchUrl = (email, page) => MAIL.switchAccount + '?' + new URLSearchParams({ Page: page || MAIL.inbox, Login: email });
