// Клиент VK API (тот же, что в расширении с музыкой). Работает и в service worker, и на страницах расширения.
// Вход — как у веб-версии VK: login.<домен>/?act=web_token по cookie браузера.
// Заголовок Origin для этих запросов подставляет правило declarativeNetRequest (см. sw.js).
// Никаких сторонних серверов: только домены VK.

export const APP_ID = 6287487;
export const API_VERSION = '5.251';
export const DOMAINS = ['vk.ru', 'vk.com'];
const AUTH_KEY = 'auth';
const TIMEOUT = 15000;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);

export class VkError extends Error {
  constructor(error) {
    super(error && (error.error_msg || error.message) || 'Ошибка VK');
    this.code = error && error.error_code;
    this.data = error || {};
  }
}
export class NotLoggedIn extends Error {
  constructor(msg) { super(msg || 'Нужно войти во ВКонтакте'); this.notLoggedIn = true; }
}

async function timedFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || TIMEOUT);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Сервер VK не ответил вовремя');
    throw new Error('Нет связи с VK: ' + e.message);
  } finally { clearTimeout(timer); }
}

function form(params) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    body.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return body;
}

// ---------- журнал для страницы диагностики ----------
const log = [];
export function diagLog(kind, text) {
  log.push({ t: new Date().toLocaleTimeString(), kind, text: String(text).slice(0, 700) });
  if (log.length > 200) log.shift();
}
export function getDiagLog() { return log.slice(); }

// ---------- авторизация ----------
let loginPromise = null;
const listeners = new Set();
export function onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Токен хранится только в памяти браузера (storage.session) и не попадает на диск.
// После перезапуска браузера он заново получается по cookie VK (один быстрый запрос).
const authStore = chrome.storage.session || chrome.storage.local;
let migrated = null;
function migrate() {
  // токен из прежних версий (лежал в storage.local) переносим в память и стираем с диска
  if (!migrated) migrated = (async () => {
    if (authStore === chrome.storage.local) return;
    const old = await chrome.storage.local.get(AUTH_KEY);
    if (old[AUTH_KEY]) {
      const cur = await authStore.get(AUTH_KEY);
      if (!cur[AUTH_KEY]) await authStore.set({ [AUTH_KEY]: old[AUTH_KEY] });
      await chrome.storage.local.remove(AUTH_KEY);
    }
  })().catch(() => {});
  return migrated;
}

export async function getAuth() {
  await migrate();
  const r = await authStore.get(AUTH_KEY);
  return r[AUTH_KEY] || null;
}

async function setAuth(auth) {
  if (auth) await authStore.set({ [AUTH_KEY]: auth });
  else await authStore.remove(AUTH_KEY);
  listeners.forEach(fn => { try { fn(auth); } catch (e) {} });
}

export async function logout() {
  await chrome.storage.local.set({ logged_out: true });
  await setAuth(null);
}

async function webToken(domain, accessToken) {
  const body = form({ version: 1, app_id: APP_ID, access_token: accessToken || undefined });
  const res = await timedFetch(`https://login.${domain}/?act=web_token`, {
    method: 'POST', body, credentials: 'include'
  });
  const json = await res.json().catch(() => null);
  if (json && json.type === 'okay' && json.data && json.data.access_token) return json.data;
  const reason = json && (json.error_info || json.error || json.type) || ('HTTP ' + res.status);
  diagLog('auth', `${domain}: вход не удался (${typeof reason === 'string' ? reason : JSON.stringify(reason)})`);
  return null;
}

async function doLogin(prev) {
  const stored = await chrome.storage.local.get('vk_domain');
  const order = [stored.vk_domain, ...DOMAINS].filter((d, i, a) => d && a.indexOf(d) === i);
  let lastError = null;
  for (const domain of order) {
    try {
      const data = await webToken(domain, prev && prev.domain === domain ? prev.token : undefined);
      if (data) {
        const auth = { token: data.access_token, user_id: data.user_id, expires: data.expires, domain };
        await chrome.storage.local.set({ vk_domain: domain });
        diagLog('auth', `${domain}: вход выполнен, id${data.user_id}`);
        if (!prev || prev.token !== auth.token || prev.user_id !== auth.user_id) await setAuth(auth);
        else await authStore.set({ [AUTH_KEY]: auth });
        return auth;
      }
    } catch (e) { lastError = e; diagLog('auth', `${domain}: ${e.message}`); }
  }
  if (prev) await setAuth(null);
  if (lastError) throw lastError;
  throw new NotLoggedIn();
}

// explicit — пользователь сам нажал «Войти»: снимает флаг ручного выхода
export function login(force, explicit) {
  if (!loginPromise) {
    loginPromise = (async () => {
      if (explicit) await chrome.storage.local.remove('logged_out');
      else if ((await chrome.storage.local.get('logged_out')).logged_out) throw new NotLoggedIn();
      const prev = await getAuth();
      if (!force && prev && prev.expires - now() > 120) return prev;
      return doLogin(prev);
    })().finally(() => { loginPromise = null; });
  }
  return loginPromise;
}

export async function ensureAuth() {
  const a = await getAuth();
  if (a && a.expires - now() > 100) return a;
  return login();
}

// ---------- вызов методов ----------
// Хук для капчи: страницы назначают функцию, которая показывает капчу и возвращает
// {captcha_sid, captcha_key} или {success_token}; в service worker хука нет.
export const hooks = { captcha: null };

export async function call(method, params = {}, attempt = 0) {
  const auth = await ensureAuth();
  const url = `https://api.${auth.domain}/method/${method}?client_id=${APP_ID}`;
  const body = form({ ...params, access_token: auth.token, v: API_VERSION, lang: 'ru' });
  const res = await timedFetch(url, { method: 'POST', body });
  const json = await res.json().catch(() => { throw new Error('VK вернул неожиданный ответ (HTTP ' + res.status + ')'); });
  if ('response' in json) return json.response;
  const err = json.error || {};
  const code = err.error_code;
  diagLog('api', `${method}: ошибка ${code} ${err.error_msg || ''}`);
  if (attempt < 3) {
    if (code === 6) { await sleep(1000); return call(method, params, attempt + 1); }
    if (code === 9) { await sleep(3000); return call(method, params, attempt + 1); }
    if (code === 10) { await sleep(1500); return call(method, params, attempt + 1); }
    if (code === 5 && attempt === 0) { await login(true); return call(method, params, attempt + 1); }
    if (code === 14 && hooks.captcha) {
      const solved = await hooks.captcha(err);
      if (solved) return call(method, { ...params, ...solved }, attempt + 1);
    }
  }
  throw new VkError(err);
}

// ---------- внутренний al_audio.php (так раздел «Моя музыка» находит и веб-версия) ----------
async function alAudio(params, query = '') {
  const auth = await ensureAuth();
  const res = await timedFetch(`https://${auth.domain}/al_audio.php${query}`, {
    method: 'POST', credentials: 'include',
    headers: { 'x-requested-with': 'XMLHttpRequest' },
    body: form(params)
  });
  if (!res.ok) throw new Error('al_audio: HTTP ' + res.status);
  const text = new TextDecoder('windows-1251').decode(await res.arrayBuffer());
  const json = JSON.parse(text);
  const payload = json.payload;
  if (!Array.isArray(payload) || payload.length < 2) throw new Error('al_audio: неожиданный ответ');
  if (parseInt(payload[0], 10) > 0) throw new Error('al_audio: код ' + payload[0]);
  return payload;
}

async function sectionIdFromAl(ownerId, section) {
  try {
    const p = await alAudio({ act: 'section', al: 1, claim: 0, is_layer: 0, owner_id: ownerId, section }, '?act=section');
    const id = p[1] && p[1][1] && p[1][1].sectionId;
    if (id) return id;
  } catch (e) { diagLog('my', 'al_audio act=section: ' + e.message); }
  const p = await alAudio({ al: 1, al_id: ownerId, section });
  const code = p[1] && typeof p[1][2] === 'string' ? p[1][2] : JSON.stringify(p[1] || '');
  const m = code.match(/"sectionId":"([^"]+)"/);
  if (!m) throw new Error('не найден sectionId');
  return m[1];
}

// ---------- расшифровка ссылок audio_api_unavailable ----------
export function decodeUrl(url, userId) {
  if (!url || url.indexOf('audio_api_unavailable') === -1) return url;
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN0PQRSTUVWXYZO123456789+/=';
  const b64 = s => {
    if (!s || s.length % 4 === 1) return false;
    let out = '', acc = 0, n = 0;
    for (let i = 0; i < s.length; i++) {
      const v = abc.indexOf(s.charAt(i));
      if (v === -1) continue;
      acc = n % 4 ? 64 * acc + v : v;
      if (n++ % 4) out += String.fromCharCode(255 & acc >> (-2 * n & 6));
    }
    return out;
  };
  const ops = {
    v: s => s.split('').reverse().join(''),
    r: (s, a) => { const arr = s.split(''); const d = abc + abc; for (let c = arr.length; c--;) { const u = d.indexOf(arr[c]); if (u !== -1) arr[c] = d.substr(u - a, 1); } return arr.join(''); },
    s: (s, a) => {
      const len = s.length; if (!len) return s;
      const perm = []; let e = Math.abs(a);
      for (let y = len; y--;) { e = (len * (y + 1) ^ e + y) % len; perm[y] = e; }
      const arr = s.split('');
      for (let c = 0; ++c < len;) arr[c] = arr.splice(perm[len - 1 - c], 1, arr[c])[0];
      return arr.join('');
    },
    i: (s, a) => ops.s(s, a ^ userId),
    x: (s, a) => { const k = a.charCodeAt(0); return s.split('').map(ch => String.fromCharCode(ch.charCodeAt(0) ^ k)).join(''); }
  };
  try {
    const parts = url.split('?extra=')[1].split('#');
    let s = b64(parts[0]);
    const tail = parts[1] === '' ? '' : b64(parts[1]);
    if (typeof tail !== 'string' || !s) return url;
    const steps = tail ? tail.split('\t') : [];
    for (let h = steps.length; h--;) {
      const args = steps[h].split('\v');
      const op = args.splice(0, 1, s)[0];
      if (!ops[op]) return url;
      s = ops[op].apply(null, args);
    }
    if (s && s.substr(0, 4) === 'http') return s;
  } catch (e) {}
  return url;
}

// ---------- нормализация объектов ----------
function pickThumb(t) {
  if (!t) return '';
  return t.photo_300 || t.photo_270 || t.photo_600 || t.photo_135 || t.photo_68 || '';
}

export function normTrack(a, userId) {
  const album = a.album || {};
  const url = decodeUrl(a.url || '', userId);
  return {
    id: a.id, owner_id: a.owner_id,
    key: `${a.owner_id}_${a.id}`,
    access_key: a.access_key || '',
    artist: (a.artist || '').trim(),
    title: (a.title || '').trim() + (a.subtitle ? ` (${a.subtitle})` : ''),
    duration: a.duration || 0,
    url,
    cover: pickThumb(album.thumb),
    restricted: !!a.content_restricted,
    fetched: Date.now()
  };
}
export const fullId = t => t.access_key ? `${t.key}_${t.access_key}` : t.key;

export function normPlaylist(p, userId) {
  const orig = p.original || {};
  return {
    id: p.id, owner_id: p.owner_id,
    key: `${p.owner_id}_${p.id}`,
    access_key: p.access_key || '',
    title: p.title || 'Без названия',
    subtitle: (p.main_artists || []).map(a => a.name).join(', ') || p.description || '',
    count: p.count || 0,
    cover: pickThumb(p.photo) || pickThumb((p.thumbs || [])[0]),
    mine: p.owner_id === userId && !p.original,
    followed: !!p.is_following || !!p.original,
    original: p.original ? { owner_id: orig.owner_id, playlist_id: orig.playlist_id, access_key: orig.access_key } : null
  };
}

const idKey = s => String(s).split('_').slice(0, 2).join('_');

// Разбор ответа catalog.* в набор блоков
export function parseCatalog(resp, userId, sectionObj) {
  const section = sectionObj || resp.section || {};
  const audios = new Map();
  (resp.audios || []).forEach(a => audios.set(`${a.owner_id}_${a.id}`, a));
  const playlists = new Map();
  (resp.playlists || []).forEach(p => playlists.set(`${p.owner_id}_${p.id}`, p));
  const blocks = [];
  let pendingTitle = '';
  for (const b of section.blocks || []) {
    const layout = b.layout || {};
    const title = layout.title || pendingTitle || '';
    if (b.data_type === 'none' && layout.name === 'header') { pendingTitle = layout.title || ''; continue; }
    if (b.data_type === 'music_audios' && b.audios_ids) {
      const items = b.audios_ids.map(id => audios.get(idKey(id))).filter(Boolean).map(a => normTrack(a, userId));
      if (items.length) blocks.push({ type: 'tracks', id: b.id, title, items, next_from: b.next_from });
      pendingTitle = '';
    } else if (b.data_type === 'music_playlists' && b.playlists_ids) {
      const items = b.playlists_ids.map(id => playlists.get(idKey(id))).filter(Boolean).map(p => normPlaylist(p, userId));
      if (items.length) blocks.push({ type: 'playlists', id: b.id, title, items });
      pendingTitle = '';
    }
  }
  if (!blocks.length && audios.size) {
    blocks.push({ type: 'tracks', title: '', items: [...audios.values()].map(a => normTrack(a, userId)) });
  }
  return { id: section.id, title: section.title || '', blocks, next_from: section.next_from || '' };
}

// ---------- методы высокого уровня ----------
export const api = {
  async me() {
    const auth = await ensureAuth();
    const [u] = await call('users.get', { user_ids: auth.user_id, fields: 'photo_100' });
    return { id: auth.user_id, name: u ? `${u.first_name} ${u.last_name}` : 'id' + auth.user_id, photo: u && u.photo_100 || '', domain: auth.domain };
  },

  // «Моя музыка»: способ, который сработал, запоминается
  myStrategy: null,
  async myTracks(cursor) {
    const auth = await ensureAuth();
    const uid = auth.user_id;
    const strategies = cursor && cursor.strategy ? [cursor.strategy] : (this.myStrategy ? [this.myStrategy, 'al', 'audio.get', 'catalog'] : ['al', 'audio.get', 'catalog']);
    let lastErr = null;
    for (const s of strategies.filter((x, i, a) => a.indexOf(x) === i)) {
      try {
        let r;
        if (s === 'audio.get') {
          const offset = cursor && cursor.offset || 0;
          const res = await call('audio.get', { owner_id: uid, count: 200, offset });
          const items = (res.items || []).map(a => normTrack(a, uid));
          const next = offset + items.length < (res.count || 0) && items.length ? { strategy: s, offset: offset + items.length } : null;
          r = { items, next, total: res.count };
        } else {
          let sectionId = cursor && cursor.sectionId;
          if (!sectionId) {
            if (s === 'al') sectionId = await sectionIdFromAl(uid, 'all');
            else {
              const res = await call('catalog.getAudio', { owner_id: uid, need_blocks: 1 });
              const secs = (res.catalog && res.catalog.sections) || [];
              const sec = secs.find(x => new RegExp(`audios${uid}(\\?|$)`).test(x.url || '')) || secs.find(x => /audios-?\d+$/.test(x.url || ''));
              if (!sec) throw new Error('раздел не найден в catalog.getAudio');
              sectionId = sec.id;
            }
          }
          const res = await call('catalog.getSection', { section_id: sectionId, start_from: cursor && cursor.from || undefined, count: 100 });
          const parsed = parseCatalog(res, uid);
          const items = [];
          parsed.blocks.filter(b => b.type === 'tracks').forEach(b => items.push(...b.items));
          r = { items, next: parsed.next_from ? { strategy: s, sectionId, from: parsed.next_from } : null };
        }
        if (this.myStrategy !== s) diagLog('my', `«Моя музыка» загружается способом: ${s}`);
        this.myStrategy = s;
        return r;
      } catch (e) {
        if (e.notLoggedIn) throw e;
        lastErr = e; diagLog('my', `способ ${s} не сработал: ${e.message}`);
      }
    }
    throw lastErr || new Error('Не удалось загрузить «Мою музыку»');
  },

  async allMyTracks() {
    const all = []; let cur = null;
    for (let i = 0; i < 100; i++) {
      const r = await this.myTracks(cur); all.push(...r.items); cur = r.next;
      if (!cur) break;
    }
    return all;
  },

  async search(query, from) {
    const auth = await ensureAuth();
    const uid = auth.user_id;
    try {
      if (from) {
        const res = await call('catalog.getSection', { section_id: from.sectionId, start_from: from.from, count: 50 });
        const p = parseCatalog(res, uid);
        return { blocks: p.blocks, next: p.next_from ? { sectionId: from.sectionId, from: p.next_from } : null };
      }
      const res = await call('catalog.getAudioSearch', { query, need_blocks: 1 });
      const cat = res.catalog || {};
      const secs = cat.sections || [];
      const sec = secs.find(s => s.id === cat.default_section) || secs[0];
      if (!sec) throw new Error('пустой каталог');
      const p = parseCatalog(res, uid, sec);
      return { blocks: p.blocks, next: p.next_from ? { sectionId: sec.id, from: p.next_from } : null };
    } catch (e) {
      if (e.notLoggedIn) throw e;
      diagLog('search', 'catalog.getAudioSearch: ' + e.message + ' → audio.search');
      const offset = from && from.offset || 0;
      const res = await call('audio.search', { q: query, count: 100, offset, auto_complete: 1, sort: 2 });
      const items = (res.items || []).map(a => normTrack(a, uid));
      return { blocks: [{ type: 'tracks', title: '', items }], next: offset + items.length < res.count && items.length ? { offset: offset + items.length } : null };
    }
  },

  // Разделы каталога (рекомендации, обзор и т.п.)
  async catalogSections() {
    const auth = await ensureAuth();
    const res = await call('catalog.getAudio', { need_blocks: 1 });
    const cat = res.catalog || {};
    return { sections: (cat.sections || []).filter(s => !/audios-?\d+(\?|$)/.test(s.url || '') && s.title !== 'Моя музыка').map(s => ({ id: s.id, title: s.title })), defaultId: cat.default_section, first: parseCatalog(res, auth.user_id, (cat.sections || []).find(s => s.id === cat.default_section)) };
  },
  async section(sectionId, from) {
    const auth = await ensureAuth();
    const res = await call('catalog.getSection', { section_id: sectionId, start_from: from || undefined });
    return parseCatalog(res, auth.user_id);
  },

  async playlists(ownerId) {
    const auth = await ensureAuth();
    const out = [];
    let offset = 0;
    for (let i = 0; i < 20; i++) {
      const res = await call('audio.getPlaylists', { owner_id: ownerId || auth.user_id, count: 100, offset });
      const items = res.items || [];
      out.push(...items.map(p => normPlaylist(p, auth.user_id)));
      offset += items.length;
      if (!items.length || offset >= (res.count || 0)) break;
    }
    return out;
  },

  async getById(ids) {
    const auth = await ensureAuth();
    const out = [];
    for (let i = 0; i < ids.length; i += 50) {
      const res = await call('audio.getById', { audios: ids.slice(i, i + 50).join(',') });
      out.push(...(Array.isArray(res) ? res : res.items || []).map(a => normTrack(a, auth.user_id)));
    }
    return out;
  },

  async playlistTracks(pl) {
    const auth = await ensureAuth();
    const src = pl.original || { owner_id: pl.owner_id, playlist_id: pl.id, access_key: pl.access_key };
    try {
      const entity = [src.owner_id, src.playlist_id, src.access_key].filter(Boolean).join('_');
      const res = await call('audio.getAudioIdsBySource', { source: 'playlist', entity_id: entity });
      const ids = (res.audios || []).map(x => x.audio_id);
      if (!ids.length) return [];
      return await this.getById(ids);
    } catch (e) {
      if (e.notLoggedIn) throw e;
      diagLog('playlist', 'getAudioIdsBySource: ' + e.message + ' → audio.get');
      const res = await call('audio.get', { owner_id: src.owner_id, album_id: src.playlist_id, access_key: src.access_key || undefined, count: 1000 });
      return (res.items || []).map(a => normTrack(a, auth.user_id));
    }
  },

  async add(t) {
    const res = await call('audio.add', { owner_id: t.owner_id, audio_id: t.id, access_key: t.access_key || undefined });
    if (typeof res === 'number') return { id: res };
    const it = res && res.items && res.items[0];
    return it ? { id: it.new_audio_id, owner_id: it.new_owner_id } : {};
  },
  async remove(t) {
    const auth = await ensureAuth();
    await call('audio.delete', { owner_id: t.my_owner_id || t.owner_id || auth.user_id, audio_id: t.my_id || t.id });
  },
  async restore(t) {
    await call('audio.restore', { owner_id: t.my_owner_id || t.owner_id, audio_id: t.my_id || t.id });
  },
  async createPlaylist(title) {
    const auth = await ensureAuth();
    const p = await call('audio.createPlaylist', { owner_id: auth.user_id, title });
    return normPlaylist(p, auth.user_id);
  },
  async renamePlaylist(pl, title) {
    await call('audio.editPlaylist', { owner_id: pl.owner_id, playlist_id: pl.id, title });
  },
  async deletePlaylist(pl) {
    await call('audio.deletePlaylist', { owner_id: pl.owner_id, playlist_id: pl.id });
  },
  async followPlaylist(pl) {
    await call('audio.followPlaylist', { owner_id: pl.owner_id, playlist_id: pl.id, access_key: pl.access_key || undefined });
  },
  async addToPlaylist(pl, t) {
    await call('audio.addToPlaylist', { owner_id: pl.owner_id, playlist_id: pl.id, audio_ids: fullId(t) });
  },
  async removeFromPlaylist(pl, t) {
    await call('audio.removeFromPlaylist', { owner_id: pl.owner_id, playlist_id: pl.id, audio_ids: t.key });
  }
};
