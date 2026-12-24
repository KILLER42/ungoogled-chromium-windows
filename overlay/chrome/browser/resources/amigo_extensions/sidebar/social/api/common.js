import { diag } from '../../common/diag.js';

export class NotConnected extends Error { constructor(m) { super(m || 'Нужно подключить соцсеть'); this.notConnected = true; } }

// ---------- MD5 (подписи запросов ОК и Моего Мира) ----------
export function md5(str) {
  const b = [...new TextEncoder().encode(str)], len = b.length;
  b.push(128); while (b.length % 64 !== 56) b.push(0);
  for (let i = 0; i < 8; i++) b.push(Math.floor(len * 8 / 2 ** (8 * i)) & 255);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let s = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < b.length; o += 64) {
    const w = Array.from({ length: 16 }, (_, i) => b[o + i * 4] | b[o + i * 4 + 1] << 8 | b[o + i * 4 + 2] << 16 | b[o + i * 4 + 3] << 24);
    let [A, B, C, D] = s;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const f = r === 0 ? B & C | ~B & D : r === 1 ? D & B | ~D & C : r === 2 ? B ^ C ^ D : C ^ (B | ~D);
      const g = r === 0 ? i : r === 1 ? (5 * i + 1) % 16 : r === 2 ? (3 * i + 5) % 16 : 7 * i % 16;
      const x = A + f + Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) + w[g] | 0, n = S[r * 4 + i % 4];
      A = D; D = C; C = B; B = B + (x << n | x >>> 32 - n) | 0;
    }
    s = [s[0] + A | 0, s[1] + B | 0, s[2] + C | 0, s[3] + D | 0];
  }
  return s.map(x => [0, 8, 16, 24].map(n => ('0' + (x >>> n & 255).toString(16)).slice(-2)).join('')).join('');
}

// ---------- вход: отдельное окно сайта соцсети; ждём адрес возврата ----------
export async function authWindow(area, url, match, width, height) {
  const win = await chrome.windows.create({ url, type: 'popup', width, height, focused: true });
  const tabId = win.tabs[0].id;
  diag(area, 'открыто окно входа ' + url.split('?')[0], true);
  return new Promise((resolve, reject) => {
    const stop = () => { chrome.tabs.onUpdated.removeListener(upd); chrome.tabs.onRemoved.removeListener(gone); };
    const upd = (id, ch) => {
      if (id !== tabId || !ch.url || !match.test(ch.url)) return;
      stop(); chrome.windows.remove(win.id).catch(() => {});
      const u = new URL(ch.url), p = new URLSearchParams(u.search);
      new URLSearchParams(u.hash.slice(1)).forEach((v, k) => p.set(k, v));
      if (p.get('error') || p.get('denied')) { diag(area, 'вход отклонён: ' + (p.get('error_description') || p.get('error') || 'отмена')); reject(new Error(p.get('error_description') || p.get('error') || 'Вход отменён')); }
      else resolve(p);
    };
    const gone = id => { if (id === tabId) { stop(); reject(new Error('Окно входа закрыто')); } };
    chrome.tabs.onUpdated.addListener(upd); chrome.tabs.onRemoved.addListener(gone);
    chrome.tabs.get(tabId).then(t => upd(tabId, { url: t.url }), () => {});   // возврат мог случиться до подписки
  });
}

// ---------- вход и ключи ----------
const TOK = id => 'social_auth_' + id, KEYS = 'social_keys';
export const loadAuth = async id => (await chrome.storage.local.get(TOK(id)))[TOK(id)] || null;
export const saveAuth = (id, a) => a ? chrome.storage.local.set({ [TOK(id)]: a }) : chrome.storage.local.remove(TOK(id));
export async function appKeys(id, defaults) {
  const own = ((await chrome.storage.local.get(KEYS))[KEYS] || {})[id] || {};
  return { ...defaults, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v)) };
}
export const query = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)).toString();
