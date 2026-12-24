// Боковая панель Амиго: лента, публикация, лайки, комментарии и сообщения.
// Переписана без RequireJS/Knockout (им нужен запрещённый в Manifest V3 eval); вид — из оригинала.
import { h, ago, safeUrl, safeImg, openTab, plural } from '../common/dom.js';
import { ask, MUSIC_ID } from '../common/friends.js';
import vk from './api/vk.js';
import ok from './api/ok.js';
import mm from './api/mm.js';
import { XPane } from './x.js';

const NETS = [vk, ok, mm], FEED_EVERY = 90000;
const $ = id => document.getElementById(id), view = $('view');
const settings = { tabs: { vk: true, ok: true, mm: true, tw: true, chat: true }, notify: true, ...(await chrome.storage.local.get('social_settings')).social_settings };
let toastT;
const toast = t => { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('show'), 5000); };
const link = (url, attrs, ...kids) => { const u = safeUrl(url); return u ? h('a', { href: u, onclick: e => { e.preventDefault(); openTab(u, !(e.ctrlKey || e.metaKey)); }, ...attrs }, ...kids) : h('span', attrs, ...kids); };
const ava = u => { const i = h('img.ava', { src: safeImg(u) || 'img/default_pic.jpg', alt: '', loading: 'lazy' }); i.addEventListener('error', () => { i.src = 'img/default_pic.jpg'; }, { once: true }); return i; };
const dur = s => s ? Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2) : '';

// текст: ссылки кликабельны, всё остальное — просто текст
function rich(text) {
  const out = [];
  String(text || '').split(/(\u0001[^\u0002]+\u0002[^\u0001]*\u0001)/).forEach(part => {
    const m = /^\u0001([^\u0002]+)\u0002([^\u0001]*)\u0001$/.exec(part);
    if (m) { out.push(link(m[1], {}, m[2])); return; }
    let at = 0;
    for (const u of part.matchAll(/https?:\/\/[^\s<>"«»]+[^\s<>"«».,!?;:)]/g)) { out.push(part.slice(at, u.index), link(u[0], {}, u[0].length > 60 ? u[0].slice(0, 57) + '…' : u[0])); at = u.index + u[0].length; }
    out.push(part.slice(at));
  });
  return out;
}
function textBlock(text) {
  if (!text) return null;
  const el = h('div.feed-text', rich(text));
  if (text.length < 420 && text.split('\n').length < 9) return el;
  el.classList.add('cut');
  const more = h('button.more', { onclick: () => { el.classList.remove('cut'); more.remove(); } }, 'Показать полностью…');
  return [el, more];
}
function attachments(list) {
  if (!list || !list.length) return null;
  const tracks = list.filter(a => a.type === 'audio').map(a => a.track);
  return h('div.att', list.map(a => {
    const src = safeImg(a.src);
    switch (a.type) {
      case 'photo': return src && link(a.url || src, { class: 'photo' }, h('img', { src, loading: 'lazy', alt: '' }));
      case 'sticker': return src && h('img.sticker', { src, alt: 'стикер' });
      case 'video': return link(a.url, { class: 'video' }, src && h('img', { src, loading: 'lazy', alt: '' }), src && h('i'), h('span', [a.title || 'Видео', dur(a.duration)].filter(Boolean).join(' · ')));
      case 'audio': return h('button.audio', { title: 'Слушать', onclick: () => play(tracks, tracks.indexOf(a.track)) }, h('i'), h('span', `${a.artist} — ${a.title}`), h('small', dur(a.duration)));
      case 'voice': return safeUrl(a.src) && h('audio', { src: safeUrl(a.src), controls: true, preload: 'none' });
      case 'link': case 'doc': return h('div.link', src && h('img', { src, alt: '', loading: 'lazy' }), h('div', link(a.url, {}, a.title || a.url || 'Ссылка'), a.desc && h('small', a.desc.slice(0, 160))));
      case 'poll': return h('div.poll', h('b', a.title), a.options.map(o => h('div', '• ' + o.text + (o.rate ? ` — ${Math.round(o.rate)}%` : ''))));
      case 'person': return h('div.person', ava(a.src), link(a.url, {}, a.title));
      default: return h('small', a.title);
    }
  }));
}
// музыка из ленты играет в расширении «Амиго — музыка ВКонтакте»; если его нет, трек открывается на сайте ВК
async function play(tracks, index) {
  const t = tracks[index], r = await ask(MUSIC_ID, { cmd: 'playList', tracks, index });
  if (r) { toast(r.error ? 'Плеер: ' + r.error : `Играет: ${t.artist} — ${t.title}`); return; }
  toast('Расширение с музыкой не найдено, открываю на сайте ВКонтакте');
  openTab(`https://vk.com/audio${t.owner_id}_${t.id}`);
}
const failText = e => e.message || String(e);
const errBox = (e, retry) => h('div.err', failText(e), ' ', retry && h('button', { onclick: retry }, 'Повторить'), ' ', h('button', { onclick: () => openTab(chrome.runtime.getURL('settings/index.html#diag')) }, 'Подробности'));

// ---------- соцсеть ----------
class Network {
  constructor(api) { this.api = api; this.el = h('section.layout-block.pane', { class: 'net-' + api.id }); this.items = []; this.ready = null; this.gen = 0; }
  show() { if (!this.ready) this.ready = this.start(); else if (this.connected && Date.now() - this.at > FEED_EVERY) this.refresh(); }
  async start() {
    this.el.replaceChildren(h('div.state', 'Загрузка…'));
    this.connected = await this.api.connected().catch(() => false);
    this.connected ? await this.openFeed() : this.welcome();
  }
  welcome(err) {
    const a = this.api; this.connected = false; this.gen++; clearInterval(this.timer);
    const btn = h('button.social-network-button-connect', { onclick: async () => {
      btn.disabled = true; btn.textContent = 'Подключаю…';
      try { await a.connect(); this.connected = true; await this.openFeed(); chatTab.reset(); } catch (e) { this.welcome(e); }
    } }, 'Подключить');
    this.el.replaceChildren(h('div.scroll', h('div.social-network-welcome', err && errBox(err),
      h('div.social-network-welcome-icon', h('img', { src: `img/start/${a.id}.png`, alt: '' })), h('h3.social-network-title', 'Подключите ' + a.title),
      h('p', a.id === 'vk' ? 'Используется ваш вход на vk.com в этом браузере, пароль вводить не нужно.' : 'В новом окне откроется сайт соцсети. Пароль вводится на нём, расширение его не видит.'),
      btn, h('div', h('button.sub', { onclick: () => this.mini() }, 'Мобильная версия в маленьком окне')))), this.toolbar());
  }
  mini() { chrome.windows.create({ url: this.api.mobile, type: 'popup', width: 430, height: 760 }); }
  toolbar() {
    const a = this.api;
    return h('div.toolbar', h('button', { onclick: () => openTab(a.site) }, 'Перейти на сайт ›'), h('button', { onclick: () => openTab(a.messages) }, 'Сообщения'),
      this.connected && h('button', { title: 'Обновить ленту', onclick: () => this.refresh(true) }, '⟳'), this.connected && h('button', { title: 'Отключить ' + a.title, onclick: async () => { await a.disconnect(); this.welcome(); chatTab.reset(); } }, 'Выйти'));
  }
  async openFeed() {
    const gen = ++this.gen; this.items = []; this.next = null; this.at = Date.now();
    this.avatar = h('span'); this.list = h('ul.feed'); this.end = h('div.state', 'Загрузка ленты…'); this.top = h('div');
    const scroll = h('div.scroll', this.top, this.list, this.end);
    scroll.addEventListener('scroll', () => { if (scroll.scrollTop + scroll.clientHeight > scroll.scrollHeight - 600) this.load(); });
    this.scroll = scroll;
    this.el.replaceChildren(this.publisher(), scroll, this.toolbar());
    this.api.me().then(u => { if (gen === this.gen) this.avatar.replaceChildren(link(u.url, { title: u.name }, ava(u.pic))); }, () => {});
    clearInterval(this.timer); this.timer = setInterval(() => { if (!document.hidden && current === this.api.id) this.refresh(); }, FEED_EVERY);
    await this.load(true);
  }
  async load(first) {
    if (this.busy || (!first && !this.next)) return;
    this.busy = true; const gen = this.gen;
    try {
      const r = await this.api.feed(first ? null : this.next);
      if (gen !== this.gen) return;
      const fresh = r.items.filter(i => !this.items.some(x => x.id === i.id));
      this.items.push(...fresh); this.list.append(...fresh.map(i => this.item(i)));
      this.next = r.next === this.next || !r.items.length && !r.next ? null : r.next; this.at = Date.now();
      this.end.replaceChildren(this.items.length ? this.next ? h('button.btn', { onclick: () => this.load() }, 'Показать ещё') : 'Это вся лента' : 'В ленте пока пусто');
    } catch (e) {
      if (gen !== this.gen) return;
      if (e.notConnected) { this.welcome(e); return; }
      this.end.replaceChildren(errBox(e, () => this.load(first)));
    } finally { if (gen === this.gen) this.busy = false; else this.busy = false; }
  }
  async refresh(user) {
    if (this.busy) return;
    const gen = this.gen; this.busy = true;
    try {
      const r = await this.api.feed(null); if (gen !== this.gen) return;
      this.at = Date.now();
      const fresh = r.items.filter(i => !this.items.some(x => x.id === i.id));
      const put = () => { this.items.unshift(...fresh); this.list.prepend(...fresh.map(i => this.item(i))); this.top.replaceChildren(); this.scroll.scrollTop = 0; badge(this.api.id, 0); };
      if (!fresh.length) { if (user === true) toast('Новых записей нет'); }
      else if (user || !this.items.length) put();
      else { this.top.replaceChildren(h('button.fresh', { onclick: put }, `${fresh.length} ${plural(fresh.length, 'новая запись', 'новые записи', 'новых записей')}`)); }
    } catch (e) { if (gen === this.gen && e.notConnected) this.welcome(e); else if (user) toast(failText(e)); }
    finally { this.busy = false; }
  }
  publisher() {
    const a = this.api; let url = null;
    const left = h('span.left'), lab = h('label'), box = h('input', { type: 'checkbox' }), send = h('button.btn', 'Отправить');
    const text = h('textarea', { placeholder: 'Что у вас нового?', oninput: () => count() });
    const count = () => { const n = a.maxText - text.value.length; left.textContent = n < 100 || text.value ? n : ''; left.classList.toggle('over', n < 0); send.disabled = n < 0 || !(text.value.trim() || box.checked); };
    const form = h('div.publish', this.avatar, h('div', text, h('div.row', lab, left, send)));
    text.addEventListener('focus', async () => {
      form.classList.add('open'); if (box.checked) return;
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      url = t && /^https?:/.test(t.url || '') ? t.url : null; lab.replaceChildren(...(url ? [box, ' Страница: ' + (t.title || url)] : [])); lab.title = url || ''; count();
    });
    box.addEventListener('change', count);
    send.addEventListener('click', async () => {
      send.disabled = true;
      try { await a.publish(text.value.trim(), box.checked ? url : null); text.value = ''; box.checked = false; form.classList.remove('open'); toast('Опубликовано: ' + a.title); setTimeout(() => this.refresh('quiet'), 1500); }
      catch (e) { if (e.notConnected) this.welcome(e); else toast(failText(e)); }
      count();
    });
    count(); return form;
  }
  item(i) {
    const a = this.api, el = h('li.feed-item');
    const act = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { if (e.notConnected) { this.welcome(e); return; } toast(failText(e)); } btn.disabled = false; };
    const like = i.likes && h('button.feed-action.feed-action__like'), paint = () => { like.classList.toggle('active', i.likes.mine); like.textContent = (i.likes.mine ? 'Нравится' : 'Мне нравится') + (i.likes.count ? ' ' + i.likes.count : ''); };
    if (like) { paint(); like.onclick = () => act(like, async () => { await a.like(i); paint(); }); }
    const rep = i.canRepost && a.repost && h('button.feed-action.feed-action__repost', { onclick: () => act(rep, async () => { if (!confirm('Поделиться записью на своей странице?')) return; await a.repost(i); toast('Готово'); }) }, 'Поделиться');
    const com = i.comments && i.comments.can && h('button.feed-action.feed-action__reply', { onclick: () => {
      const old = el.querySelector('.comment'); if (old) { old.remove(); return; }
      const t = h('textarea', { placeholder: 'Комментарий…' }), s = h('button.btn', { onclick: () => act(s, async () => { if (!t.value.trim()) return; await a.comment(i, t.value.trim()); form.remove(); toast('Комментарий отправлен'); }) }, 'ОК'), form = h('div.comment', t, s);
      el.append(form); t.focus();
    } }, 'Комментировать' + (i.comments.count ? ' ' + i.comments.count : ''));
    el.append(...[h('div.head', ava(i.author.pic), h('div', link(i.author.url, {}, i.author.name), h('div.feed-description', link(i.url, { class: 'feed-datetime' }, ago(i.date)), i.story && ' ' + i.story))),
      textBlock(i.text), attachments(i.attachments), i.repost && h('div.feed-child', link(i.repost.author.url, { class: 'published_by' }, i.repost.author.name), textBlock(i.repost.text), attachments(i.repost.attachments)),
      (like || rep || com) && h('div.feed-actions', like, rep, com)].flat().filter(Boolean));
    return el;
  }
}

// ---------- сообщения ----------
class Chat {
  constructor() { this.el = h('section.layout-block.pane.chat'); this.data = {}; this.err = {}; }
  show() { if (!this.started) this.start(); if (this.dialog) this.loadHistory(); }
  reset() { this.stopAll(); this.started = false; this.data = {}; this.err = {}; if (current === 'chat') this.start(); else if (settings.tabs.chat) this.start(); }
  stopAll() { (this.stops || []).forEach(f => f()); this.stops = []; }
  async start() {
    this.started = true; this.stopAll();
    const on = this.nets = [];
    for (const a of NETS) if (a.hasChat && settings.tabs[a.id] && await a.connected().catch(() => false)) on.push(a);
    for (const a of on) {
      this.update(a);
      let t; const kick = () => { clearTimeout(t); t = setTimeout(() => this.update(a), 300); };
      if (a.watch) this.stops.push(a.watch(kick), () => clearTimeout(t));
      else { const iv = setInterval(() => this.update(a), a.poll); this.stops.push(() => clearInterval(iv)); }
    }
    this.renderList();
  }
  async update(a) {
    try {
      const list = await a.dialogs(), old = this.data[a.id]; this.data[a.id] = list; delete this.err[a.id];
      if (old && settings.notify) for (const d of list) { const p = old.find(x => x.id === d.id); if (d.unread > (p ? p.unread : 0) && !(this.dialog && this.dialog.id === d.id && !document.hidden && current === 'chat')) chrome.notifications.create('chat|' + a.id + '|' + d.id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title: d.name, message: d.last || 'Новое сообщение', contextMessage: a.title }); }
    } catch (e) { this.err[a.id] = e; }
    badge('chat', Object.values(this.data).flat().filter(d => d.unread).length);
    if (this.dialog) { if (this.dialog.net === a.id && current === 'chat') this.loadHistory(); } else this.renderList();
  }
  renderList() {
    if (this.dialog) return;
    if (!this.search) { this.search = h('input', { type: 'text', placeholder: 'Поиск контактов', oninput: () => this.fill() }); this.box = h('div.scroll'); }
    if (this.search.parentNode !== this.el) this.el.replaceChildren(this.search, this.box);
    this.fill();
  }
  fill() {
    const q = this.search.value.trim().toLowerCase(), out = [];
    for (const a of this.nets || []) {
      out.push(h('h4', a.title));
      if (this.err[a.id]) { out.push(errBox(this.err[a.id], () => this.update(a))); continue; }
      const list = this.data[a.id]; if (!list) { out.push(h('p', 'Загрузка…')); continue; }
      const rows = list.filter(d => !q || d.name.toLowerCase().includes(q)); if (!rows.length) out.push(h('p', q ? 'Никого не найдено' : 'Диалогов нет'));
      out.push(...rows.slice(0, 200).map(d => h('button.buddy', { onclick: () => this.open(a, d) }, ava(d.pic), h('div', h('b', d.name), d.last && h('small', d.last.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1'))), d.unread ? h('span.n', String(d.unread)) : d.online && h('span.on'))));
    }
    if (!(this.nets || []).length) out.push(h('p', 'Подключите ВКонтакте или Мой Мир — здесь появятся диалоги.'));
    if (settings.tabs.ok) out.push(h('h4', 'Одноклассники'), h('p', 'Чат Одноклассников работал через встроенный в Амиго XMPP, которого нет в Chromium. ', link(ok.messages, {}, 'Открыть сообщения на сайте')));
    this.box.replaceChildren(...out);
  }
  open(a, d) {
    this.dialog = { ...d, api: a }; this.lastKey = null; this.msgs = h('div.scroll', h('div.state', 'Загрузка…'));
    const text = h('textarea', { placeholder: 'Сообщение… Enter — отправить', disabled: !d.canWrite }), btn = h('button.btn', { disabled: !d.canWrite }, '➤');
    const send = async () => { const v = text.value.trim(); if (!v || btn.disabled) return; btn.disabled = true; try { await a.send(d.id, v); text.value = ''; await this.loadHistory(); } catch (e) { toast('Не отправлено: ' + failText(e)); } btn.disabled = false; text.focus(); };
    btn.onclick = send; text.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
    this.el.replaceChildren(h('div.layout-block.dlg', h('header', h('button', { title: 'К списку', onclick: () => { this.dialog = null; this.renderList(); } }, '‹'), ava(d.pic), h('b', link(d.url, {}, d.name))), this.msgs, h('div.chat-form', text, btn)));
    this.loadHistory(); text.focus();
  }
  async loadHistory() {
    const d = this.dialog, box = this.msgs; if (!d) return;
    try {
      const list = await d.api.history(d.id); if (this.dialog !== d) return;
      const key = list.map(m => m.id + m.text).join('|'); 
      if (key !== this.lastKey) {
        const down = this.lastKey === null || box.scrollHeight - box.scrollTop - box.clientHeight < 80; this.lastKey = key;
        box.replaceChildren(...list.map(m => h('div.chat-message', { class: m.out ? 'outbox' : 'inbox' }, d.group && !m.out && m.author && h('span.who', m.author.name), rich(m.text), attachments(m.attachments), h('div.chat-message__time', ago(m.date)))));
        if (!list.length) box.append(h('div.state', 'Сообщений пока нет'));
        if (down) box.scrollTop = box.scrollHeight;
      }
      if (d.unread && !document.hidden) { d.unread = 0; d.api.markRead(d.id).then(() => this.update(d.api), () => {}); }
    } catch (e) { if (this.dialog === d) { this.lastKey = null; box.replaceChildren(errBox(e, () => this.loadHistory())); } }
  }
}

// ---------- вкладки ----------
const chatTab = new Chat(), panes = Object.fromEntries(NETS.map(a => [a.id, new Network(a)])); panes.tw = new XPane(); panes.chat = chatTab;
let current = null;
const names = { ...Object.fromEntries(NETS.map(a => [a.id, a.title])), tw: 'X (Twitter)', chat: 'Сообщения' };
const visible = Object.keys(names).filter(id => settings.tabs[id]);
function badge(id, n) { const b = document.querySelector(`#tab-${id} .tabs-counter`); if (b) { b.textContent = n || ''; b.classList.toggle('showed', n > 0); } }
function select(id) {
  current = id;
  document.querySelectorAll('.app-tabs-tab').forEach(t => { const on = t.id === 'tab-' + id; t.classList.toggle('active', on); t.querySelector('img').src = `img/tabs/${t.dataset.id}_${on ? 'active' : 'disable'}.png`; t.firstChild.setAttribute('aria-selected', on); });
  // сайт X остаётся в странице скрытым: при снятии с неё он загружался бы заново
  const el = panes[id].el;
  for (const old of [...view.children]) if (old !== el) old === panes.tw.el ? old.hidden = true : old.remove();
  el.hidden = false; if (el.parentNode !== view) view.append(el);
  panes[id].show(); localStorage.setItem('social_tab', id);
}
$('tabs').append(...visible.map(id => h('li.app-tabs-tab', { id: 'tab-' + id, 'data-id': id }, h('button', { title: names[id], role: 'tab', onclick: () => select(id) }, h('img', { alt: names[id] }), h('i.tabs-counter')))));
$('menu').onclick = () => openTab(chrome.runtime.getURL('settings/index.html#social'));
if (visible.length) select(visible.includes(localStorage.getItem('social_tab')) ? localStorage.getItem('social_tab') : visible[0]);
else view.append(h('div.state', 'Все вкладки скрыты в настройках.'));
if (settings.tabs.chat && !chatTab.started) chatTab.start();
document.addEventListener('visibilitychange', () => { if (!document.hidden && current) panes[current].show(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.social_settings) location.reload(); });

// капча ВКонтакте
vk.hooks.captcha = err => new Promise(done => {
  if (!err.captcha_img || !err.captcha_sid) { toast('ВКонтакте просит подтвердить, что вы не робот: откройте vk.com'); done(null); return; }
  const inp = h('input', { type: 'text', autocomplete: 'off' }), box = h('div.captcha', h('form', h('b', 'Введите код с картинки'), h('img', { src: err.captcha_img }), inp, h('button.btn', 'Отправить')));
  box.addEventListener('submit', e => { e.preventDefault(); box.remove(); done(inp.value ? { captcha_sid: err.captcha_sid, captcha_key: inp.value } : null); });
  box.addEventListener('click', e => { if (e.target === box) { box.remove(); done(null); } });
  document.body.append(box); inp.focus();
});
