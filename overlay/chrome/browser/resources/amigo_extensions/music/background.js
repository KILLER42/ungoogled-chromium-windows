// Фоновая часть: очередь воспроизведения, связь с offscreen-документом (там играет звук),
// правила сети, горячие клавиши. Данные о себе никуда не отправляет.
import { listen, SIDEBAR_ID } from './common/friends.js';
import { api, ensureAuth, getAuth, diagLog, getDiagLog, normTrack } from './js/vk.js';

// путь относительно этого файла: работает и отдельно, и внутри общего расширения (папка music/)
const OFFSCREEN = new URL('offscreen.html', import.meta.url).pathname.replace(/^\//, '');
const STATE_KEY = 'player_state';   // настройки, позиция, история (небольшой)
const QUEUE_KEY = 'player_queue';   // очередь (большой: пишется только при изменении)
const POS_SAVE_EVERY = 10000;       // позиция во время игры сохраняется не чаще раза в 10 с
const SETTINGS_KEY = 'settings';
const URL_TTL = 20 * 60 * 1000;
const DEFAULT_SETTINGS = { strictNetwork: true };

// Хосты, с которыми расширению разрешено работать в строгом режиме
export const ALLOWED_DOMAINS = ['vk.ru', 'vk.com', 'vk.me', 'vkuser.net', 'vkuseraudio.net', 'vkuseraudio.ru', 'vkuseraudio.com', 'vkuser.ru', 'okcdn.ru', 'mycdn.me', 'userapi.com', 'vk-cdn.net'];
const AD_DOMAINS = ['ad.mail.ru', 'r.mail.ru', 'top-fwz1.mail.ru', 'ads.vk.com', 'ad.vk.com', 'ads.vk.ru', 'ad.vk.ru', 'adv.vk.com', 'adv.vk.ru', 'stats.vk-portal.net', 'mc.yandex.ru', 'privacy-cs.mail.ru'];

// ---------- сетевые правила ----------
async function installRulesNow() {
  const id = chrome.runtime.id;
  const { [SETTINGS_KEY]: s = {} } = await chrome.storage.local.get(SETTINGS_KEY);
  const settings = { ...DEFAULT_SETTINGS, ...s };
  const origin = d => ({ type: 'modifyHeaders', requestHeaders: [{ header: 'origin', operation: 'set', value: `https://${d}/` }] });
  const rules = [];
  let n = 1;
  for (const d of ['vk.ru', 'vk.com']) {
    rules.push({ id: n++, priority: 10, action: origin(d), condition: { urlFilter: `|https://login.${d}/?act=web_token`, initiatorDomains: [id] } });
    rules.push({ id: n++, priority: 10, action: origin(d), condition: { urlFilter: `|https://${d}/al_audio.php`, initiatorDomains: [id] } });
    rules.push({ id: n++, priority: 10, action: origin(d), condition: { urlFilter: `|https://api.${d}/method/`, initiatorDomains: [id] } });
  }
  // Рекламные и счётные хосты VK/Mail.ru — всегда блокируются
  rules.push({ id: n++, priority: 100, action: { type: 'block' }, condition: { requestDomains: AD_DOMAINS, initiatorDomains: [id] } });
  if (settings.strictNetwork) {
    // Строгий режим: сетевые запросы расширения (кроме картинок) — только к доменам VK и его CDN.
    // Только фоновые запросы (service worker и offscreen-документ, вне вкладок): там работает плеер.
    const bg = { tabIds: [chrome.tabs ? chrome.tabs.TAB_ID_NONE : -1] };
    rules.push({ id: n++, priority: 1, action: { type: 'block' }, condition: { regexFilter: '^https?://', initiatorDomains: [id], resourceTypes: ['xmlhttprequest', 'media', 'other', 'websocket'], ...bg } });
    rules.push({ id: n++, priority: 2, action: { type: 'allow' }, condition: { requestDomains: ALLOWED_DOMAINS, initiatorDomains: [id], ...bg } });
  }
  const old = await chrome.declarativeNetRequest.getSessionRules();
  const removeRuleIds = [...new Set([...old.map(r => r.id), ...rules.map(r => r.id)])];
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds, addRules: rules });
  const oldDyn = await chrome.declarativeNetRequest.getDynamicRules();
  if (oldDyn.length) await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: oldDyn.map(r => r.id) });
}
// Установка правил строго по очереди: два одновременных вызова давали
// «Rule with id 1 does not have a unique ID».
let rulesQueue = Promise.resolve();
function installRules() {
  const run = rulesQueue.then(installRulesNow);
  rulesQueue = run.catch(e => console.warn('rules', e));
  return run;
}
const rulesReady = installRules().catch(() => {});

// ---------- состояние плеера ----------
const st = {
  queue: [], pos: -1, order: [], playing: false, loading: false,
  time: 0, duration: 0, buffered: 0,
  volume: 0.8, muted: false, repeat: false, shuffle: false,
  source: '', history: [], error: '', unavailable: {},
  qVer: 1, hVer: 1      // версии очереди и истории: по ним окна понимают, что список изменился
};
// Служебные поля треков в хранилище и окна не уходят
const cleanTrack = ({ _tries, _urlAge, ...t }) => t;
let restored = null;
function restore() {
  if (!restored) restored = chrome.storage.local.get([STATE_KEY, QUEUE_KEY]).then(r => {
    const s = r[STATE_KEY] || {};
    const q = r[QUEUE_KEY];
    // старый формат хранил очередь в player_state
    const queuePart = q || (s.queue ? { queue: s.queue, order: s.order, source: s.source } : null);
    const { queue, order, source, ...rest } = s;
    Object.assign(st, rest, queuePart || {}, { playing: false, loading: false, error: '', qVer: 1, hVer: 1 });
    if (!q && s.queue) savedQVer = -1, save();   // перенос в новый формат
  });
  return restored;
}

// Запись на диск: маленький ключ — при изменениях (позиция во время игры — раз в 10 с),
// очередь — только если она изменилась.
let saveTimer = null, savedQVer = 1, lastPosSave = 0;
function queueChanged() { st.qVer++; }
function historyChanged() { st.hVer++; }
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const { pos, time, duration, volume, muted, repeat, shuffle, history } = st;
    const data = { [STATE_KEY]: { pos, time, duration, volume, muted, repeat, shuffle, history: history.map(cleanTrack) } };
    if (savedQVer !== st.qVer) { data[QUEUE_KEY] = { queue: st.queue.map(cleanTrack), order: st.order, source: st.source }; savedQVer = st.qVer; }
    lastPosSave = Date.now();
    chrome.storage.local.set(data);
  }, 400);
}
function savePosition() {
  if (Date.now() - lastPosSave >= POS_SAVE_EVERY) save();
}

// Окнам очередь и история отправляются только когда изменились (по версии, отдельно для каждого окна)
const ports = new Set();
const portVer = new WeakMap();
function publicState(port) {
  const s = { ...st, current: st.queue[st.pos] ? cleanTrack(st.queue[st.pos]) : null };
  if (port) {
    const v = portVer.get(port) || {};
    if (v.q === st.qVer) delete s.queue, delete s.order; else s.queue = st.queue.map(cleanTrack);
    if (v.h === st.hVer) delete s.history; else s.history = st.history.map(cleanTrack);
    portVer.set(port, { q: st.qVer, h: st.hVer });
  }
  return s;
}
function broadcast(full = true) {
  const small = full ? null : { type: 'time', time: st.time, duration: st.duration, buffered: st.buffered, playing: st.playing, loading: st.loading };
  for (const p of ports) { try { p.postMessage(small || { type: 'state', state: publicState(p) }); } catch (e) {} }
}
function notify(text, kind = 'error') {
  for (const p of ports) { try { p.postMessage({ type: 'message', text, kind }); } catch (e) {} }
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'ui') return;
  ports.add(port);
  port.onDisconnect.addListener(() => ports.delete(port));
  restore().then(() => port.postMessage({ type: 'state', state: publicState(port) }));
  port.onMessage.addListener(msg => handle(msg).catch(e => { console.error(e); notify(e.message); }));
});

// ---------- offscreen ----------
let creating = null;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: OFFSCREEN, reasons: ['AUDIO_PLAYBACK'], justification: 'Воспроизведение музыки в фоне'
    }).finally(() => { creating = null; });
  }
  await creating;
}
async function toOffscreen(cmd, data = {}) {
  await ensureOffscreen();
  for (let i = 0; i < 20; i++) {
    try { return await chrome.runtime.sendMessage({ target: 'offscreen', cmd, ...data }); }
    catch (e) { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('Не удалось запустить проигрыватель');
}
async function offscreenAlive() {
  try { return await chrome.offscreen.hasDocument(); } catch (e) { return false; }
}

// ---------- ссылки на поток ----------
const hostAllowed = url => {
  try { const h = new URL(url).hostname; return ALLOWED_DOMAINS.some(d => h === d || h.endsWith('.' + d)); } catch (e) { return false; }
};

async function freshUrl(track, force) {
  if (!force && track.url && Date.now() - (track.fetched || 0) < URL_TTL) return track.url;
  const [t] = await api.getById([track.access_key ? `${track.key}_${track.access_key}` : track.key]);
  if (t) { track.url = t.url; track.fetched = Date.now(); if (t.duration) track.duration = t.duration; }
  return track.url;
}

// ---------- управление ----------
let skipStreak = 0;
let playToken = 0;
let loadSeq = 0;      // номер текущей загрузки в offscreen
const RETRY_DELAYS = [300, 1500];   // повторы со свежей ссылкой перед пропуском трека

function buildOrder(keepCurrent = true) {
  const idx = st.queue.map((_, i) => i);
  if (st.shuffle) {
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    if (keepCurrent && st.pos >= 0) { idx.splice(idx.indexOf(st.pos), 1); idx.unshift(st.pos); }
  }
  st.order = idx;
  queueChanged();
}

function neighbour(dir) {
  if (!st.queue.length) return -1;
  if (st.order.length !== st.queue.length) buildOrder();
  const at = st.order.indexOf(st.pos);
  let nxt = at + dir;
  if (nxt >= st.order.length) nxt = 0;
  if (nxt < 0) nxt = st.order.length - 1;
  return st.order[nxt];
}

async function startTrack(pos, at = 0, forceLoad = false, retry = 0) {
  const token = ++playToken;
  st.pos = pos; st.time = at; st.error = ''; st.loading = true; st.playing = true; st.buffered = 0;
  const track = st.queue[pos];
  if (!track) { st.loading = false; st.playing = false; broadcast(); return; }
  if (!retry) track._tries = 0;
  st.duration = track.duration || 0;
  broadcast(); save();
  try {
    const has = !forceLoad && await offscreenAlive() && await toOffscreen('has', { key: track.key });
    if (has && has.loaded) {
      await toOffscreen('resume', { key: track.key });
    } else {
      let url = await freshUrl(track, retry > 0);
      if (token !== playToken) return;
      if (!url) throw Object.assign(new Error('Трек недоступен для прослушивания'), { unavailable: true });
      if (!hostAllowed(url) && (await settings()).strictNetwork) throw Object.assign(new Error('Поток с неизвестного хоста заблокирован: ' + new URL(url).hostname), { unavailable: true });
      track._urlAge = Math.round((Date.now() - (track.fetched || 0)) / 1000);
      await toOffscreen('load', { key: track.key, load: ++loadSeq, url, at, volume: st.muted ? 0 : st.volume, meta: { title: track.title, artist: track.artist, cover: track.cover } });
    }
    if (st.history[0] !== track) { st.history = [track, ...st.history.filter(t => t.key !== track.key)].slice(0, 100); historyChanged(); }
    save();
  } catch (e) {
    if (token !== playToken) return;
    onTrackError(track, e.message, e.unavailable);
  }
}

async function onTrackError(track, message, unavailable, detail) {
  st.loading = false;
  const name = track ? track.artist + ' — ' + track.title : '';
  const tries = track ? (track._tries || 0) : 0;
  diagLog('play', `${name}: ${message} [попытка ${tries + 1}/${RETRY_DELAYS.length + 1}, ссылке ${track && track._urlAge != null ? track._urlAge + ' с' : '?'}]`);
  if (detail) { diagLog('play', `  ↳ ${detail}`); console.warn('[player]', name, detail); }
  if (track && !unavailable && tries < RETRY_DELAYS.length) {
    // Ссылка могла устареть или сервер ответил временной ошибкой — берём новую и пробуем ещё
    track._tries = tries + 1;
    const token = playToken, pos = st.pos, at = st.time;
    st.loading = true; broadcast(false);
    await new Promise(r => setTimeout(r, RETRY_DELAYS[tries]));
    if (token !== playToken) return;
    return startTrack(pos, at, true, track._tries);
  }
  if (track) { st.unavailable[track.key] = true; track._tries = 0; }
  st.error = message;
  notify(`Не удалось воспроизвести «${track ? track.title : ''}»: ${message}. Переключаю на следующий трек.`);
  skipStreak++;
  if (skipStreak >= 5 || st.queue.length < 2) { st.playing = false; skipStreak = 0; broadcast(); return; }
  broadcast();
  const token = playToken;
  setTimeout(() => { if (token === playToken) next(true); }, 1200);
}

async function next(auto) {
  if (!st.queue.length) return;
  const at = st.order.indexOf(st.pos);
  if (auto && !st.repeat && at === st.order.length - 1 && !st.shuffle) {
    // конец очереди — начинаем сначала, но на паузе
    st.playing = false; st.pos = st.order[0]; st.time = 0;
    await toOffscreen('stop').catch(() => {});
    broadcast(); save(); return;
  }
  await startTrack(neighbour(1));
}
async function prev() {
  if (st.time > 4) return seek(0);
  await startTrack(neighbour(-1));
}
async function seek(sec) {
  st.time = sec;
  if (await offscreenAlive()) await toOffscreen('seek', { time: sec }).catch(() => {});
  broadcast(); save();
}
async function toggle() {
  await restore();
  if (st.pos < 0 && st.queue.length) return startTrack(0);
  if (st.playing) {
    st.playing = false; broadcast();
    if (await offscreenAlive()) await toOffscreen('pause').catch(() => {});
    save();
  } else if (st.pos >= 0) {
    await startTrack(st.pos, st.time);
  }
}

async function settings() {
  const { [SETTINGS_KEY]: s = {} } = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...s };
}

async function handle(msg) {
  await restore();
  switch (msg.cmd) {
    case 'playList': {
      st.queue = msg.tracks.map(t => ({ ...t }));
      st.source = msg.source || '';
      st.unavailable = {};
      skipStreak = 0;
      st.pos = msg.index || 0;
      queueChanged();
      buildOrder();
      return startTrack(st.pos);
    }
    case 'playIndex': skipStreak = 0; return startTrack(msg.index);
    case 'toggle': return toggle();
    case 'next': skipStreak = 0; return next(false);
    case 'prev': skipStreak = 0; return prev();
    case 'seek': return seek(msg.time);
    case 'volume':
      st.volume = msg.volume; if (msg.volume > 0) st.muted = false;
      if (await offscreenAlive()) await toOffscreen('volume', { volume: st.muted ? 0 : st.volume }).catch(() => {});
      broadcast(); save(); return;
    case 'mute':
      st.muted = !st.muted;
      if (await offscreenAlive()) await toOffscreen('volume', { volume: st.muted ? 0 : st.volume }).catch(() => {});
      broadcast(); save(); return;
    case 'repeat': st.repeat = !st.repeat; broadcast(); save(); return;
    case 'shuffle': st.shuffle = !st.shuffle; buildOrder(); broadcast(); save(); return;
    case 'enqueue': {
      const tracks = msg.tracks.map(t => ({ ...t }));
      if (msg.next && st.pos >= 0) {
        st.queue.splice(st.pos + 1, 0, ...tracks);
      } else st.queue.push(...tracks);
      buildOrder();
      if (st.pos < 0) st.pos = 0;
      broadcast(); save();
      notify(tracks.length === 1 ? `«${tracks[0].title}» добавлен в очередь` : `Добавлено в очередь: ${tracks.length}`, 'info');
      return;
    }
    case 'removeFromQueue': {
      const i = msg.index;
      if (i < 0 || i >= st.queue.length) return;
      const wasCurrent = i === st.pos;
      st.queue.splice(i, 1);
      if (i < st.pos) st.pos--;
      buildOrder();
      if (!st.queue.length) { st.pos = -1; st.playing = false; await toOffscreen('stop').catch(() => {}); }
      else if (wasCurrent) {
        if (st.pos >= st.queue.length) st.pos = 0;
        if (st.playing) await startTrack(st.pos); else st.time = 0;
      }
      broadcast(); save(); return;
    }
    case 'moveInQueue': {
      const n = st.queue.length;
      if (!Number.isInteger(msg.from) || !Number.isInteger(msg.to) || msg.from < 0 || msg.to < 0 || msg.from >= n || msg.to >= n || msg.from === msg.to) return;
      const [t] = st.queue.splice(msg.from, 1);
      st.queue.splice(msg.to, 0, t);
      const cur = st.pos;
      if (cur === msg.from) st.pos = msg.to;
      else if (msg.from < cur && msg.to >= cur) st.pos--;
      else if (msg.from > cur && msg.to <= cur) st.pos++;
      buildOrder(); broadcast(); save(); return;
    }
    case 'clearQueue':
      st.queue = []; st.pos = -1; st.order = []; st.playing = false; st.time = 0; st.duration = 0; queueChanged();
      await toOffscreen('stop').catch(() => {});
      broadcast(); save(); return;
    case 'updateTrack': {
      // после добавления/удаления в «Мою музыку»
      for (const t of st.queue) if (t.key === msg.key) Object.assign(t, msg.patch);
      for (const t of st.history) if (t.key === msg.key) Object.assign(t, msg.patch);
      queueChanged(); historyChanged();
      broadcast(); save(); return;
    }
    case 'clearHistory': st.history = []; historyChanged(); broadcast(); save(); return;
    case 'settingsChanged': await installRules(); return;
  }
}

// ---------- сообщения от offscreen и страниц ----------
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.target === 'bg') {
    restore().then(() => onPlayerEvent(msg));
    return false;
  }
  if (msg.target === 'bg-query') {
    (async () => {
      await restore();
      if (msg.q === 'diag') {
        const rules = await chrome.declarativeNetRequest.getSessionRules();
        reply({ log: getDiagLog(), rules: rules.length, offscreen: await offscreenAlive(), state: publicState() });
      } else if (msg.q === 'cmd') {
        await handle(msg.msg); reply({ ok: true });
      }
    })().catch(e => reply({ error: e.message }));
    return true;
  }
  return false;
});

function onPlayerEvent(m) {
  const cur = st.queue[st.pos];
  if (m.key && cur && m.key !== cur.key) return;
  if (m.load && m.load !== loadSeq) return;      // событие от прошлой загрузки
  switch (m.ev) {
    case 'time':
      st.time = m.time; if (m.duration && isFinite(m.duration)) st.duration = m.duration;
      st.buffered = m.buffered || 0;
      broadcast(false); savePosition(); break;
    case 'playing':
      st.loading = false; st.playing = true; st.error = ''; skipStreak = 0;
      if (cur) { if (cur._tries) diagLog('play', `${cur.artist} — ${cur.title}: заиграл с попытки ${cur._tries + 1}`); cur._tries = 0; }
      broadcast(); break;
    case 'waiting': st.loading = true; broadcast(false); break;
    case 'paused': if (st.playing) { st.playing = false; broadcast(); save(); } break;
    case 'ended':
      if (st.repeat) startTrack(st.pos); else next(true);
      break;
    case 'error': onTrackError(cur, m.message || 'ошибка потока', m.unavailable, m.detail); break;
    case 'media': // кнопки мультимедиа / системный медиа-центр
      if (m.action === 'next') next(false);
      else if (m.action === 'prev') prev();
      else if (m.action === 'play' || m.action === 'pause') toggle();
      break;
  }
}

// ---------- горячие клавиши ----------
chrome.commands.onCommand.addListener(async cmd => {
  await restore();
  if (cmd === 'toggle-play') toggle();
  else if (cmd === 'next-track') next(false);
  else if (cmd === 'prev-track') prev();
});

// Правила ставятся при каждом запуске фоновой части (выше), отдельные вызовы при установке не нужны.

// Проверка входа при старте (без лишних запросов: только если токен истёк)
rulesReady.then(() => getAuth()).then(a => { if (a) ensureAuth().catch(() => {}); });

// ---------- другие расширения ----------
async function openPlayer() {
  const url = chrome.runtime.getURL('app.html');
  const tab = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(c => c.documentUrl && c.documentUrl.startsWith(url));
  if (tab) { await chrome.windows.update(tab.windowId, { focused: true }); await chrome.tabs.update(tab.tabId, { active: true }); }
  else await chrome.windows.create({ url, type: 'popup', width: 1150, height: 850 });
}
listen({
  // музыка из ленты боковой панели
  playList: async (msg, sender) => {
    if (sender.id !== SIDEBAR_ID) throw new Error('нет доступа');
    if (!Array.isArray(msg.tracks) || !msg.tracks[msg.index]) throw new Error('пустой список');
    await handle({ cmd: 'playList', tracks: msg.tracks, index: msg.index, source: 'Лента ВКонтакте' });
  },
  open: openPlayer,
  // очередь, история и настройки прежнего плеера, встроенного в Пульт: только пока здесь ещё пусто
  import: async msg => {
    await restore();
    const d = msg.data || {}, q = d[QUEUE_KEY];
    if (st.queue.length || st.history.length || !(d[STATE_KEY] || q)) return { ok: true, imported: false };
    const data = {};
    for (const k of [STATE_KEY, QUEUE_KEY, SETTINGS_KEY, 'search_history', 'vk_domain', 'logged_out']) if (d[k] !== undefined) data[k] = d[k];
    await chrome.storage.local.set(data);
    restored = null; await restore();
    st.qVer = 2; st.hVer = 2; savedQVer = 2; for (const p of ports) portVer.delete(p);
    await installRules(); broadcast();
    return { ok: true, imported: true };
  }
});

export { normTrack };
