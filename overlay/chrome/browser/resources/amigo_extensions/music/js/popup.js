// Мини-плеер в кнопке на панели браузера.
import { $, player, setMessageBox, openMainWindow } from './ui/core.js';
import { buildAside } from './ui/aside.js';

setMessageBox($('#messages'));
player.connect();
const closePopup = () => window.close();
const open = hash => openMainWindow(hash).then(closePopup);
buildAside($('aside'), { compact: true, onInfo: () => open('#nowplaying') });
$('#open-main').addEventListener('click', () => open(''));
// ссылки внутри мини-плеера ведут в главное окно
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (a) { e.preventDefault(); open(a.getAttribute('href')); }
}, true);
window.addEventListener('hashchange', () => { const h = location.hash; history.replaceState(null, '', location.pathname); open(h); });
