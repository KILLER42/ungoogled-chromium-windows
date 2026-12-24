// Почта Mail.ru: проверка раз в минуту (chrome.alarms), уведомления, звук,
// связь с почтовой плиткой Пульта. Письма и адреса хранятся только в памяти браузера.
import { MAIL } from '../common/api-config.js';
import { getAccounts, getMailbox, switchUrl } from './api.js';

const ALARM = 'mail-check', STATE = 'mail_state', SEEN = 'mail_seen', SETTINGS = 'mail_settings';
const DEFAULTS = { enabled: true, sound: true, notification: true, folders: {} };
const ICON = chrome.runtime.getURL('mail/mail.png');
export const getSettings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(SETTINGS))[SETTINGS] });
const getState = async () => (await chrome.storage.session.get(STATE))[STATE] || { status: 'init', accounts: [], at: 0 };

const watched = (settings, email, folder) => { const f = settings.folders[email]; return !f || f.includes(folder); };

async function publish(st) {
  await chrome.storage.session.set({ [STATE]: st });
  // плитка «Почта» в открытых новых вкладках
  chrome.runtime.sendMessage({ type: 'email_info', originatorId: -5, data: tileInfo(st) }).catch(() => {});
}
function tileInfo(st) {
  const a = st.accounts.find(x => x.current) || st.accounts[0];
  return a ? { email: a.email, mail_cnt: a.count, avatar: MAIL.avatar + encodeURIComponent(a.email) } : {};
}

let running = null;
export function check() {
  if (!running) running = run().finally(() => { running = null; });
  return running;
}
async function run() {
  const settings = await getSettings(), prev = await getState();
  if (!settings.enabled) { const st = { status: 'off', accounts: [], at: Date.now() }; await publish(st); return st; }
  let st;
  try {
    const acc = await getAccounts();
    if (acc.noauth) st = { status: 'noauth', accounts: [], at: Date.now() };
    else {
      const accounts = await Promise.all(acc.emails.map(async email => {
        const current = email === acc.current, base = { email, current, folders: [], messages: [], count: 0 };
        try {
          const box = await getMailbox(email);
          return { ...base, ...box, messages: box.messages.filter(m => watched(settings, email, m.folder)).slice(0, 30), count: box.folders.filter(f => watched(settings, email, f.id)).reduce((n, f) => n + f.unread, 0) };
        } catch (e) {
          // папки недоступны: для текущего ящика остаётся общий счётчик NaviData
          const old = prev.accounts.find(a => a.email === email);
          return { ...base, count: current ? acc.count : 0, folders: old ? old.folders : [], partial: e.message };
        }
      }));
      st = { status: 'ok', accounts, at: Date.now() };
      await announce(st, settings);
    }
  } catch (e) {
    st = { status: 'error', error: e.message, accounts: prev.accounts, at: Date.now() };
  }
  await publish(st);
  return st;
}

// Новые письма = те, чьих номеров не было при прошлой проверке и которые не старше последнего известного
// (сервер отдаёт 50 писем: после прочтения одного в список поднимается старое, оно не новое). Первая проверка ящика — без уведомлений.
async function announce(st, settings) {
  const seen = (await chrome.storage.local.get(SEEN))[SEEN] || {}, fresh = [], next = {};
  for (const a of st.accounts) {
    if (a.partial) { if (seen[a.email]) next[a.email] = seen[a.email]; continue; }
    const old = seen[a.email];
    if (old && old.ids) fresh.push(...a.messages.filter(m => !old.ids.includes(m.id) && m.date >= old.last).map(m => ({ ...m, email: a.email })));
    next[a.email] = { ids: [...new Set([...a.messages.map(m => m.id), ...(old && old.ids || [])])].slice(0, 300), last: Math.max(old && old.last || 0, ...a.messages.map(m => m.date)) };
  }
  if (JSON.stringify(next) !== JSON.stringify(seen)) await chrome.storage.local.set({ [SEEN]: next });
  if (!fresh.length) return;
  if (settings.notification) {
    const buttons = [{ title: 'Открыть' }, { title: 'Настройки' }];
    if (fresh.length <= 3) for (const m of fresh) chrome.notifications.create(`mail|${m.email}|${m.id}`, { type: 'basic', iconUrl: ICON, title: m.from, message: m.subject, contextMessage: m.email, silent: true, buttons });
    else chrome.notifications.create('mail|' + fresh[0].email + '|', { type: 'list', iconUrl: ICON, title: 'Новые письма: ' + fresh.length, message: '', silent: true, buttons, items: fresh.slice(0, 5).map(m => ({ title: m.from, message: m.subject })) });
  }
  if (settings.sound) beep().catch(e => console.warn('звук письма', e.message));
}

// Звук: в фоновой части его проиграть нельзя, поэтому на пару секунд создаётся невидимый документ
async function beep() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: 'mail/sound.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Звук нового письма' });
}

async function openMail(email, id) {
  const st = await getState(), page = id ? MAIL.read + encodeURIComponent(id) : MAIL.inbox;
  const a = st.accounts.find(x => x.email === email);
  await chrome.tabs.create({ url: a && !a.current ? switchUrl(email, page) : page });
}
chrome.notifications.onClicked.addListener(id => {
  if (!id.startsWith('mail|')) return;
  const [, email, msg] = id.split('|');
  chrome.notifications.clear(id); openMail(email, msg);
});
chrome.notifications.onButtonClicked.addListener((id, i) => {
  if (!id.startsWith('mail|')) return;
  const [, email, msg] = id.split('|');
  chrome.notifications.clear(id);
  if (i === 1) chrome.tabs.create({ url: chrome.runtime.getURL('settings/index.html#mail') }); else openMail(email, msg);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.target !== 'mail') return false;
  (async () => {
    if (msg.q === 'state') { const st = await getState(); if (Date.now() - st.at > 30000) return st.at ? (check(), st) : check(); return st; }
    if (msg.q === 'check') return check();
    if (msg.q === 'tile') { const st = await getState(); return tileInfo(st.at ? st : await check()); }
    if (msg.q === 'sound-end') return chrome.offscreen.closeDocument().catch(() => {});
    if (msg.q === 'open') return openMail(msg.email, msg.id);
  })().then(r => reply(r === undefined ? { ok: true } : r), e => reply({ status: 'error', error: e.message, accounts: [] }));
  return true;
});

chrome.alarms.onAlarm.addListener(async a => {
  if (a.name !== ALARM) return;
  const st = await getState();
  // без входа в почту или при ошибке — реже: раз в 5 минут
  if ((st.status === 'noauth' || st.status === 'error') && Date.now() - st.at < 290000) return;
  check();
});
// Вход, выход, чтение письма: перепроверка, когда загрузилась страница почты (адрес никуда не пишется)
let tabTimer = null;
chrome.tabs.onUpdated.addListener((id, ch, tab) => {
  if (ch.status !== 'complete' || !/^https:\/\/(e|auth|account)\.mail\.ru\//.test(tab.url || '')) return;
  clearTimeout(tabTimer); tabTimer = setTimeout(check, 2000);
});
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[SETTINGS]) (running || Promise.resolve()).then(check); });
chrome.alarms.get(ALARM).then(a => { if (!a) chrome.alarms.create(ALARM, { periodInMinutes: 1 }); });
getState().then(st => { if (!st.at) check(); });
