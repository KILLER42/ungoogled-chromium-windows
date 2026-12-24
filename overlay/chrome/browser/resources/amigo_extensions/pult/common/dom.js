// h('div.cls', {attrs}, ...children) — разметка без innerHTML: чужой текст всегда остаётся текстом.
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
export const plural = (n, a, b, c) => { const d = n % 10, e = n % 100; return d === 1 && e !== 11 ? a : d > 1 && d < 5 && (e < 12 || e > 14) ? b : c; };
// только http(s); http на https не меняем для ссылок, но картинки грузим по https
export const safeUrl = u => { try { const x = new URL(String(u).replace(/^\/\//, 'https://')); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };
export const safeImg = u => { const x = u && safeUrl(u); return x ? x.replace(/^http:/, 'https:') : null; };
export function ago(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date(), min = Math.round((now - d) / 60000);
  const p = x => ('0' + x).slice(-2), hm = p(d.getHours()) + ':' + p(d.getMinutes());
  if (min < 1) return 'только что';
  if (min < 60) return `${min} ${plural(min, 'минуту', 'минуты', 'минут')} назад`;
  if (d.toDateString() === now.toDateString()) return 'сегодня в ' + hm;
  if (d.toDateString() === new Date(now - 864e5).toDateString()) return 'вчера в ' + hm;
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}${d.getFullYear() === now.getFullYear() ? '' : '.' + d.getFullYear()} в ${hm}`;
}
export const openTab = (url, active = true) => chrome.tabs.create({ url, active });
