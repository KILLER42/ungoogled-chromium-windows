// Мой Мир: OAuth и REST-методы из Амиго (stream.*, messages.*, friends.*).
import { MM } from '../../common/api-config.js';
import { requestJson, diag } from '../../common/diag.js';
import { md5, authWindow, loadAuth, saveAuth, appKeys, query, NotConnected } from './common.js';
const AREA = 'Мой Мир';
async function token(body, keys) {
  const { json } = await requestJson(AREA, MM.token, { method: 'POST', body: new URLSearchParams({ client_id: keys.client_id, client_secret: keys.private_key, ...body }) });
  if (!json.access_token) { diag(AREA, 'токен не выдан: ' + JSON.stringify(json).slice(0, 300)); throw new Error('Мой Мир не выдал токен: ' + (json.error_description || json.error || 'неизвестная ошибка')); }
  const a = { token: json.access_token, refresh: json.refresh_token, uid: json.x_mailru_vid || '', expires: Date.now() + (Number(json.expires_in) || 86400) * 1000 };
  await saveAuth('mm', a); return a;
}
let goodApi = null;
async function call(method, params = {}) {
  let auth = await loadAuth('mm'); if (!auth) throw new NotConnected();
  const keys = await appKeys('mm', MM.keys);
  if (auth.refresh && auth.expires - Date.now() < 600000) {
    try { auth = await token({ grant_type: 'refresh_token', refresh_token: auth.refresh }, keys); }
    catch (e) { if (auth.expires < Date.now() && !e.network) { await saveAuth('mm', null); throw new NotConnected('Вход устарел, подключитесь заново.'); } }
  }
  const p = { ...params, method, app_id: keys.client_id, format: 'json', session_key: auth.token };
  p.sig = md5(auth.uid + Object.keys(p).sort().map(k => k + '=' + p[k]).join('') + keys.secret_key);
  let last;
  for (const url of goodApi ? [goodApi] : MM.api) {
    let json;
    try { ({ json } = await requestJson(AREA, url + '?' + query(p))); } catch (e) { last = e; continue; }
    const err = json && json.error;
    if (err) {
      if ([102, 105].includes(err.error_code)) { await saveAuth('mm', null); throw new NotConnected('Вход устарел, подключитесь заново.'); }
      throw new Error('Мой Мир: ' + (err.error_msg || 'ошибка ' + err.error_code));
    }
    goodApi = url; return json;
  }
  throw last;
}
const person = a => a ? { id: a.uid, name: [a.first_name, a.last_name].filter(Boolean).join(' ') || a.nick || 'Пользователь', url: a.link, pic: a.pic_big || a.pic, female: a.sex === 1, online: !!a.is_online } : { name: 'Мой Мир', url: MM.site };
// ответы приходят с HTML-разметкой: оставляем только текст (DOMParser ничего не выполняет и не загружает)
const strip = s => new DOMParser().parseFromString(String(s || '').replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent;
const VERB = { '1-1': ['добавил', 'добавила', 'фотографии'], '1-2': ['добавил', 'добавила', 'видео'], '1-7': ['добавил', 'добавила', 'музыку'], '3-3': ['вступил', 'вступила', 'в группу'], '5-1': ['добавил', 'добавила', 'друзей'], '5-26': ['поделился', 'поделилась', 'ссылкой'] };
export function parseMm(list) {
  return (Array.isArray(list) ? list : []).map(e => {
    const d = e.subevent || e, author = person(e.author || (e.authors || d.authors || [])[0]), v = VERB[d.type || e.type];
    const att = (d.attachments || []).map(a => a.object === 'image' ? { type: 'photo', src: a.src, url: a.click_url } : a.object === 'video' ? { type: 'video', src: a.image_filed || a.src, url: a.click_url, title: a.title } : a.object === 'user' ? { type: 'person', title: person(a).name, url: a.link, src: a.pic } : a.object === 'music' ? { type: 'link', title: [a.author, a.name || a.title].filter(Boolean).join(' — '), url: a.click_url || MM.site } : a.url ? { type: 'link', url: a.url, title: a.title || a.url } : null).filter(Boolean);
    return { id: e.id || d.id, author, date: Number(e.time || d.time) * 1000 || 0, url: d.click_url || d.generator && d.generator.url || author.url,
      story: e.subtype === 'like' ? 'понравилась запись' : e.subtype === 'comment' ? (author.female ? 'прокомментировала' : 'прокомментировал') + ' запись' : v ? v[author.female ? 1 : 0] + ' ' + v[2] : '',
      text: strip(d.user_text || d.description || d.title), attachments: att, thread: e.thread_id || d.thread_id,
      likes: (e.thread_id || d.thread_id) && d.is_likeable ? { count: d.likes_count || 0, mine: !!d.is_liked_by_me, can: true } : null, comments: { can: !!d.is_commentable && !!(e.thread_id || d.thread_id), count: 0 } };
  });
}
export default {
  id: 'mm', title: 'Мой Мир', site: MM.site, mobile: MM.mobile, messages: MM.messages, maxText: 400, hasChat: true, poll: 15000,
  connected: async () => !!(await loadAuth('mm')),
  async connect() {
    const keys = await appKeys('mm', MM.keys);
    const p = await authWindow(AREA, MM.authorize + '?' + query({ client_id: keys.client_id, scope: MM.scope, response_type: 'code', redirect_uri: MM.redirect }), /^https?:\/\/connect\.mail\.ru\/oauth\/success\.html/, 480, 620);
    if (!p.get('code')) throw new Error('Мой Мир не вернул код входа');
    await token({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: MM.redirect, format: 'json' }, keys);
  },
  disconnect: () => saveAuth('mm', null),
  async me() { const r = await call('users.getInfo'); return person(r && r[0]); },
  async feed(skip) { const items = parseMm(await call('stream.get', { limit: 20, filter_group: 'bro', ...(skip && { skip }) })); return { items, next: items.length ? items[items.length - 1].id : null }; },
  async like(it) { await call(it.likes.mine ? 'stream.unlike' : 'stream.like', { thread_id: it.thread }); it.likes.mine = !it.likes.mine; it.likes.count += it.likes.mine ? 1 : -1; },
  comment: (it, text) => call('stream.comment', { thread_id: it.thread, text }),
  publish: (text, link) => link ? call('stream.share', { user_text: text, url: link }) : call('stream.post', { user_text: text }),
  async dialogs() {
    const [friends, unread] = await Promise.all([call('friends.get', { ext: 1 }), call('messages.getThreadsList', { only_unread: 1 }).catch(() => [])]);
    const n = Object.fromEntries((Array.isArray(unread) ? unread : []).map(t => [t.user && t.user.uid, t.unread || 0]));
    return (Array.isArray(friends) ? friends : []).map(f => ({ ...person(f), id: String(f.uid), net: 'mm', unread: n[f.uid] || 0, canWrite: true })).sort((a, b) => b.unread - a.unread || b.online - a.online);
  },
  async history(id) { const r = await call('messages.getThread', { uid: id, limit: 50 }); return (Array.isArray(r) ? r : []).reverse().map(m => ({ id: m.ID, out: Number(m.type) === 0, date: Number(m.time) * 1000, text: strip(m.filtered_message) })); },
  send: (id, text) => call('messages.post', { uid: id, message: text }),
  markRead: id => call('messages.getThread', { uid: id, limit: 0, set_read: 1 })
};
