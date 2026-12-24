import { h, ago } from '../common/dom.js';
import { MAIL } from '../common/api-config.js';
const app = document.getElementById('app');
const ask = (q, x) => chrome.runtime.sendMessage({ target: 'mail', q, ...x });
const go = url => { chrome.tabs.create({ url }); try { window.top.close(); } catch (e) {} };
const open = (email, id) => ask('open', { email, id }).then(() => { try { window.top.close(); } catch (e) {} });
const note = (text, label, fn) => h('div.note', h('p', text), label && h('button.primary', { onclick: fn }, label));

function render(st) {
  const out = [];
  if (!st || st.status === 'init') out.push(note('Проверяю почту…'));
  else if (st.status === 'off') out.push(note('Проверка почты выключена.', 'Настройки', () => go(chrome.runtime.getURL('settings/index.html#mail'))));
  else if (st.status === 'noauth') out.push(note('Войдите в почту Mail.ru — здесь появятся ваши ящики и новые письма.', 'Войти в почту', () => go(MAIL.login)));
  else if (st.status === 'error' && !st.accounts.length) out.push(note('Не удалось проверить почту: ' + st.error + '. Подробности — в «Диагностике».', 'Открыть диагностику', () => go(chrome.runtime.getURL('settings/index.html#diag'))));
  for (const a of st && st.accounts || []) {
    const img = h('img', { alt: '', src: MAIL.avatar + encodeURIComponent(a.email) });
    img.addEventListener('error', () => { img.src = '../img/extensions/at-sign.png'; }, { once: true });
    out.push(h('button.acc', { class: a.current ? 'active' : '', title: 'Открыть ящик', onclick: () => open(a.email) }, img, h('b', a.email), a.count > 0 && h('span.count', String(a.count))));
    a.messages.slice(0, st.accounts.length > 1 ? 3 : 8).forEach(m => out.push(h('button.msg', { onclick: () => open(a.email, m.id) },
      h('div', h('strong', m.from), h('time', ago(m.date))), h('span', m.subject), m.snippet && h('span.snip', m.snippet))));
    if (a.partial) out.push(h('div.warn', 'Список писем недоступен (' + a.partial + ')' + (a.current ? ', показан общий счётчик.' : '.')));
  }
  if (st && st.status === 'error' && st.accounts.length) out.push(h('div.warn', 'Последняя проверка не удалась: ' + st.error));
  out.push(h('footer', h('button', { onclick: () => go(MAIL.compose) }, 'Написать'), h('button', { onclick: () => ask('check').then(render) }, 'Проверить'), h('button', { onclick: () => go(chrome.runtime.getURL('settings/index.html#mail')) }, 'Настройки')));
  app.replaceChildren(...out);
}
render(null);
ask('state').then(render);
chrome.storage.session.onChanged.addListener(c => { if (c.mail_state) render(c.mail_state.newValue); });
