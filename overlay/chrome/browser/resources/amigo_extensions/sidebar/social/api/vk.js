// ВКонтакте: вход и запросы — по вашему входу на vk.com в браузере (common/vk.js).
// Методы 2017 года (messages.get, uid/gid, wall.addLike) заменены действующими.
import * as vk from '../../common/vk.js';
import { VK } from '../../common/api-config.js';
import { diag } from '../../common/diag.js';
import { NotConnected } from './common.js';

const people = new Map();
const HIDDEN = ['ads', 'ads_easy_promote', 'promo_button', 'app_widget', 'authors_rec', 'recommended_groups', 'recommended_artists'];
async function call(method, params) {
  try { return await vk.call(method, params); }
  catch (e) { diag('ВКонтакте', `${method}: ${e.code ? 'ошибка ' + e.code + ' ' : ''}${e.message}`); if (e.notLoggedIn) throw new NotConnected('Войдите на vk.com в этом браузере и нажмите «Подключить» ещё раз.'); throw e; }
}
function learn(r) {
  for (const p of r.profiles || []) people.set(p.id, { id: p.id, name: `${p.first_name || ''} ${p.last_name || ''}`.trim(), url: 'https://vk.com/' + (p.screen_name || 'id' + p.id), pic: p.photo_100 || p.photo_50, female: p.sex === 1, online: !!p.online });
  for (const g of r.groups || []) people.set(-g.id, { id: -g.id, name: g.name, url: 'https://vk.com/' + (g.screen_name || 'club' + g.id), pic: g.photo_100 || g.photo_50 });
  for (const c of r.contacts || []) people.set('c' + c.id, { id: c.id, name: c.name, url: null });
}
const who = id => people.get(id) || { id, name: id < 0 ? 'Сообщество' : 'Пользователь', url: id < 0 ? 'https://vk.com/club' + -id : 'https://vk.com/id' + id };
const best = (sizes, w = 600) => { const s = (sizes || []).filter(x => x.url || x.src).sort((a, b) => a.width - b.width); const x = s.find(q => q.width >= w) || s[s.length - 1]; return x && (x.url || x.src); };
function attach(a) {
  const d = a[a.type] || {};
  switch (a.type) {
    case 'photo': case 'posted_photo': return { type: 'photo', src: best(d.sizes) || d.photo_604, url: `https://vk.com/photo${d.owner_id}_${d.id}` };
    case 'graffiti': return { type: 'photo', src: d.url, url: d.url };
    case 'sticker': return { type: 'sticker', src: best(d.images, 128) };
    case 'video': return { type: 'video', src: best(d.image), url: `https://vk.com/video${d.owner_id}_${d.id}`, title: d.title, duration: d.duration };
    case 'audio': return { type: 'audio', track: vk.normTrack(d), title: d.title, artist: d.artist, duration: d.duration };
    case 'doc': return { type: 'doc', url: d.url, title: d.title };
    case 'link': return { type: 'link', url: d.url, title: d.title, desc: d.description, src: d.photo && best(d.photo.sizes, 150) };
    case 'poll': return { type: 'poll', title: d.question, options: (d.answers || []).map(x => ({ text: x.text, rate: x.rate })), url: `https://vk.com/poll${d.owner_id}_${d.id}` };
    case 'note': return { type: 'link', url: d.view_url, title: d.title };
    case 'page': return { type: 'link', url: d.view_url, title: d.title };
    case 'audio_message': return { type: 'voice', src: d.link_mp3, duration: d.duration };
    case 'wall': return { type: 'link', url: `https://vk.com/wall${d.to_id || d.owner_id}_${d.id}`, title: 'Запись на стене' };
    default: return { type: 'other', title: 'Вложение: ' + a.type };
  }
}
// ссылки внутри текста: [id1|Имя], [club1|Группа]
export const vkText = t => String(t || '').replace(/\[((?:id|club|public|event)\d+|https?:[^|\]]+)\|([^\]]+)\]/g, (m, id, name) => `\u0001${/^http/.test(id) ? id : 'https://vk.com/' + id}\u0002${name}\u0001`);
function post(p) {
  const src = p.source_id || p.owner_id || p.from_id, id = p.post_id || p.id;
  if (p.type === 'photo' || p.type === 'photo_tag' || p.type === 'wall_photo') {
    const ph = (p.photos || p.photo_tags || {}).items || [];
    return { id: `${p.type}_${src}_${p.date}`, author: who(src), date: p.date * 1000, story: (who(src).female ? 'добавила' : 'добавил') + ' фотографии', attachments: ph.map(x => attach({ type: 'photo', photo: x })), url: who(src).url };
  }
  const copy = (p.copy_history || [])[0];
  return { id: `wall${src}_${id}`, owner: src, post: id, author: who(src), date: p.date * 1000, url: `https://vk.com/wall${src}_${id}`, text: vkText(p.text),
    story: copy ? (who(src).female ? 'поделилась записью' : 'поделился записью') : p.post_source && p.post_source.data === 'profile_photo' ? 'обновление фотографии' : '',
    attachments: (p.attachments || []).map(attach),
    repost: copy && { author: who(copy.owner_id), text: vkText(copy.text), attachments: (copy.attachments || []).map(attach) },
    likes: { count: p.likes && p.likes.count || 0, mine: !!(p.likes && p.likes.user_likes), can: true },
    comments: { can: !!(p.comments && p.comments.can_post), count: p.comments && p.comments.count || 0 },
    canRepost: !!(p.likes && p.likes.can_publish) };
}
const isAd = p => p.marked_as_ads || HIDDEN.includes(p.type) || p.is_promoted_post_stealth;

const adapter = {
  id: 'vk', title: 'ВКонтакте', site: VK.site, mobile: VK.mobile, messages: VK.messages, maxText: 3000, hasChat: true, hooks: vk.hooks,
  async connected() { const a = await vk.getAuth(); if (a) return true; if ((await chrome.storage.local.get('logged_out')).logged_out) return false; try { await vk.ensureAuth(); return true; } catch (e) { return false; } },
  async connect() {
    try { await vk.login(true, true); }
    catch (e) { diag('ВКонтакте', 'вход: ' + e.message); if (e.notLoggedIn) { chrome.tabs.create({ url: 'https://vk.com/' }); throw new NotConnected('Войдите на открывшейся странице ВКонтакте, затем нажмите «Подключить» ещё раз.'); } throw e; }
  },
  disconnect: () => vk.logout(),
  async me() { const [u] = await call('users.get', { fields: 'photo_100,screen_name,sex' }); learn({ profiles: [u] }); return who(u.id); },
  async feed(cursor) {
    const r = await call('newsfeed.get', { filters: 'post,photo,photo_tag,note', count: 20, start_from: cursor || undefined, fields: 'photo_100,screen_name,sex' });
    learn(r);
    return { items: (r.items || []).filter(p => !isAd(p)).map(post), next: r.next_from || null };
  },
  async like(it) { const r = await call(it.likes.mine ? 'likes.delete' : 'likes.add', { type: 'post', owner_id: it.owner, item_id: it.post }); it.likes.mine = !it.likes.mine; it.likes.count = r.likes; },
  comment: (it, text) => call('wall.createComment', { owner_id: it.owner, post_id: it.post, message: text }),
  repost: it => call('wall.repost', { object: it.id }),
  publish: (text, link) => call('wall.post', { message: text, attachments: link || undefined }),

  // ---------- сообщения ----------
  async dialogs() {
    const r = await call('messages.getConversations', { count: 50, extended: 1, fields: 'photo_100,screen_name,sex,online' });
    learn(r);
    return (r.items || []).map(({ conversation: c, last_message: m }) => {
      const peer = c.peer, chat = peer.type === 'chat' ? { name: c.chat_settings && c.chat_settings.title || 'Беседа', pic: c.chat_settings && c.chat_settings.photo && c.chat_settings.photo.photo_100, url: 'https://vk.com/im/convo/' + peer.id } : who(peer.id);
      return { ...chat, id: String(peer.id), net: 'vk', unread: c.unread_count || 0, last: m && (m.text || 'Вложение'), date: m && m.date * 1000, canWrite: !c.can_write || c.can_write.allowed, group: peer.type === 'chat' };
    });
  },
  async history(id) {
    const r = await call('messages.getHistory', { peer_id: id, count: 50, extended: 1, fields: 'photo_100,screen_name' });
    learn(r);
    return (r.items || []).reverse().map(m => ({ id: m.id || m.conversation_message_id, out: !!m.out, date: m.date * 1000, text: vkText(m.text), author: who(m.from_id), attachments: (m.attachments || []).map(attach) }));
  },
  send: (id, text) => call('messages.send', { peer_id: id, message: text, random_id: Math.floor(Math.random() * 2147483647) }),
  markRead: id => call('messages.markAsRead', { peer_id: id }),
  // Ожидание новых сообщений (Long Poll): cb() вызывается при любом изменении
  watch(cb) {
    let stop = false; const ctrl = new AbortController();
    (async () => {
      let s = null, fails = 0;
      while (!stop) {
        try {
          if (!s) s = await call('messages.getLongPollServer', { lp_version: 3 });
          const r = await fetch(`https://${s.server}?act=a_check&key=${s.key}&ts=${s.ts}&wait=25&mode=2&version=3`, { signal: ctrl.signal, credentials: 'omit' });
          const j = await r.json();
          if (j.failed === 1) s.ts = j.ts; else if (j.failed) s = null; else { s.ts = j.ts; fails = 0; if ((j.updates || []).length) cb(); }
        } catch (e) {
          if (stop) return;
          s = null; if (++fails === 1) diag('ВКонтакте', 'long poll: ' + e.message);
          await new Promise(r => setTimeout(r, Math.min(60000, 5000 * fails)));
          if (!stop) cb();
        }
      }
    })();
    return () => { stop = true; ctrl.abort(); };
  }
};
export default adapter;
