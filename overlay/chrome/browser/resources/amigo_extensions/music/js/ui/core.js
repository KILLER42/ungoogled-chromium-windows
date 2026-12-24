// Общие помощники интерфейса: связь с фоном, построение DOM, меню, диалоги, сообщения.
import { hooks } from '../vk.js';

// ---------- DOM ----------
export function h(tag, attrs, ...children) {
  const m = tag.match(/^([a-z0-9-]+)?((?:[.#][^.#]+)*)$/i);
  const el = document.createElement(m[1] || 'div');
  (m[2].match(/[.#][^.#]+/g) || []).forEach(p => p[0] === '.' ? el.classList.add(p.slice(1)) : (el.id = p.slice(1)));
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
export const icon = name => h('i.glyphicon.glyphicon-' + name);
export const $ = (sel, root = document) => root.querySelector(sel);

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const hh = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many;
}
export function setBg(el, url) { el.style.backgroundImage = url ? `url("${url.replace(/"/g, '%22')}")` : ''; }

// ---------- связь с фоном ----------
export const player = {
  state: null, port: null, listeners: new Set(),
  connect() {
    this.port = chrome.runtime.connect({ name: 'ui' });
    this.port.onMessage.addListener(m => {
      if (m.type === 'state') {
        // очередь и история приходят только при изменении — иначе берём прежние
        const prev = this.state;
        if (!('queue' in m.state)) { m.state.queue = prev ? prev.queue : []; m.state.order = prev ? prev.order : []; }
        if (!('history' in m.state)) m.state.history = prev ? prev.history : [];
        this.state = m.state;
      }
      else if (m.type === 'time' && this.state) Object.assign(this.state, { time: m.time, duration: m.duration, buffered: m.buffered, playing: m.playing, loading: m.loading });
      if (m.type === 'message') showMessage(m.text, m.kind);
      this.listeners.forEach(fn => fn(m.type, this.state));
    });
    // после переподключения фон пришлёт полное состояние (новый порт — новые версии)
    this.port.onDisconnect.addListener(() => { this.port = null; setTimeout(() => this.connect(), 300); });
  },
  send(cmd, data = {}) {
    if (!this.port) this.connect();
    this.port.postMessage({ cmd, ...data });
  },
  on(fn) { this.listeners.add(fn); if (this.state) fn('state', this.state); return () => this.listeners.delete(fn); },
  get current() { return this.state && this.state.current; }
};

// ---------- сообщения ----------
let msgBox = null;
export function setMessageBox(el) { msgBox = el; }
export function showMessage(text, kind = 'error', ttl) {
  if (!msgBox) { console.warn(text); return; }
  msgBox.classList.remove('empty');
  const item = h('li.page-messages-list-item.' + (kind === 'info' ? 'info' : 'error'), { onclick: () => remove() },
    h('i.page-messages-item-icon'), h('span.page-messages-item-text', { text }), h('div.page-messages-item-remove.glyphicon.glyphicon-remove'));
  const remove = () => { item.remove(); if (!msgBox.children.length) msgBox.classList.add('empty'); };
  msgBox.append(item);
  while (msgBox.children.length > 3) msgBox.firstChild.remove();
  setTimeout(remove, ttl || (kind === 'info' ? 3500 : 8000));
}
export function errorText(e) {
  if (!e) return 'Неизвестная ошибка';
  if (e.notLoggedIn) return 'Нужно войти во ВКонтакте';
  if (e.code === 15 || e.code === 201) return 'Нет доступа к этим аудиозаписям';
  if (e.code === 14) return 'VK запросил капчу — попробуйте ещё раз';
  return e.message || String(e);
}

// ---------- всплывающее меню ----------
let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
document.addEventListener('mousedown', e => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); closeDialog(); } });
window.addEventListener('blur', closeMenu);

// items: [{title, onClick, disabled} | '-' | {header} | {submenu: [...] }]
export function showMenu(anchor, items) {
  closeMenu();
  const list = h('ul.add-to-playlist-container');
  const build = (arr, target) => arr.forEach(it => {
    if (it === '-') { target.append(h('hr.menu-divider')); return; }
    if (it.header) { target.append(h('p.add-to-playlist-title', { text: it.header })); return; }
    if (it.element) { target.append(it.element); return; }
    target.append(h('li' + (it.disabled ? '.disabled' : ''), {
      text: it.title,
      onclick: e => { e.stopPropagation(); if (it.disabled) return; closeMenu(); it.onClick(); }
    }));
  });
  build(items, list);
  const pop = h('div.popover.bottom.vkm-menu', null, h('div.arrow'), h('div.popover-content', null, list));
  document.body.append(pop);
  pop.style.display = 'block';
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, ph = pop.offsetHeight;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(6, Math.min(left, window.innerWidth - w - 6));
  let top = r.bottom;
  if (top + ph + 10 > window.innerHeight && r.top - ph - 10 > 0) { pop.classList.replace('bottom', 'top'); top = r.top - ph - 10; }
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
  pop.querySelector('.arrow').style.left = (r.left + r.width / 2 - left) + 'px';
  openMenu = pop;
  return pop;
}

// ---------- диалоги ----------
let dialog = null;
export function closeDialog(value) {
  if (!dialog) return;
  const d = dialog; dialog = null; d.el.remove(); d.resolve(value);
}
export function showDialog({ title, body, buttons }) {
  closeDialog();
  return new Promise(resolve => {
    const footer = h('div.vkm-dialog-buttons');
    const el = h('div.vkm-dialog-overlay', { onmousedown: e => { if (e.target === el) closeDialog(null); } },
      h('div.vkm-dialog', null, title ? h('h3.vkm-dialog-title', { text: title }) : null, h('div.vkm-dialog-body', null, body), footer));
    for (const b of buttons) footer.append(h('button.btn.btn-sm' + (b.primary ? '.btn-general' : '.btn-default'), { type: 'button', text: b.title, onclick: () => closeDialog(b.value()) }));
    dialog = { el, resolve };
    document.body.append(el);
    const input = el.querySelector('input');
    if (input) {
      input.focus(); input.select && input.select();
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = buttons.find(x => x.primary); if (b) closeDialog(b.value()); } });
    }
  });
}
export function promptDialog(title, value = '', placeholder = '') {
  const input = h('input.form-control', { type: 'text', value, placeholder, maxlength: 128 });
  return showDialog({ title, body: input, buttons: [
    { title: 'Отмена', value: () => null },
    { title: 'Сохранить', primary: true, value: () => input.value.trim() || null }
  ] });
}
export function confirmDialog(title, text, okTitle = 'Да') {
  return showDialog({ title, body: h('p', { text }), buttons: [
    { title: 'Отмена', value: () => false },
    { title: okTitle, primary: true, value: () => true }
  ] });
}

// Капча VK
hooks.captcha = async err => {
  if (err.captcha_img && err.captcha_sid) {
    const input = h('input.form-control', { type: 'text', placeholder: 'Текст с картинки' });
    const img = h('img.vkm-captcha-img', { src: err.captcha_img + (err.captcha_img.includes('?') ? '&' : '?') + 'r=' + Date.now(), alt: 'капча' });
    const key = await showDialog({ title: 'VK просит подтвердить, что вы не робот', body: h('div', null, img, input), buttons: [
      { title: 'Отмена', value: () => null }, { title: 'Отправить', primary: true, value: () => input.value.trim() || null }
    ] });
    return key ? { captcha_sid: err.captcha_sid, captcha_key: key } : null;
  }
  if (err.redirect_uri) {
    const ok = await showDialog({ title: 'VK просит пройти проверку', body: h('p', { text: 'Откроется окно VK с проверкой. Пройдите её, закройте окно и нажмите «Повторить».' }), buttons: [
      { title: 'Отмена', value: () => false }, { title: 'Открыть проверку', primary: true, value: () => true }
    ] });
    if (!ok) return null;
    await new Promise(resolve => {
      chrome.windows.create({ url: err.redirect_uri, type: 'popup', width: 520, height: 640 }, w => {
        const onRemoved = id => { if (id === w.id) { chrome.windows.onRemoved.removeListener(onRemoved); resolve(); } };
        chrome.windows.onRemoved.addListener(onRemoved);
      });
    });
    return {};
  }
  return null;
};

// ---------- открытие главного окна ----------
export async function openMainWindow(hash = '') {
  const url = new URL('app.html', location.href).href.replace(/#.*$/, '');
  let ctx = [];
  try { ctx = await chrome.runtime.getContexts({ contextTypes: ['TAB'] }); } catch (e) {}
  const found = ctx.find(c => c.documentUrl && c.documentUrl.startsWith(url));
  if (found) {
    await chrome.windows.update(found.windowId, { focused: true });
    if (hash) await chrome.tabs.update(found.tabId, { url: url + hash, active: true });
    return;
  }
  await chrome.windows.create({ url: url + hash, type: 'popup', width: 1150, height: 850 });
}
