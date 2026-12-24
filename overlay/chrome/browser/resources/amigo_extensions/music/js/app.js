// Главное окно плеера.
import { api, ensureAuth, login, logout, getAuth, getDiagLog, onAuthChange, call, DOMAINS } from './vk.js';
import { h, icon, $, player, fmtTime, plural, setBg, setMessageBox, showMessage, errorText, confirmDialog, promptDialog } from './ui/core.js';
import { library, trackMenu, renamePlaylistFlow } from './ui/library.js';
import { trackList, playlistTiles } from './ui/tracks.js';
import { buildAside } from './ui/aside.js';

const content = $('#page');
const navTop = $('#nav-top');
const navSections = $('#nav-sections');
setMessageBox($('#messages'));
player.connect();
buildAside($('aside'));

let me = null;
let sectionsCache = null;
let renderToken = 0;
// Отписки раздела: выполняются при переходе на другой раздел
const leaveHandlers = [];
const onLeave = fn => { leaveHandlers.push(fn); return fn; };

// ---------- навигация ----------
const MENU = [
  { hash: '#my', title: 'Моя музыка' },
  { hash: '#nowplaying', title: 'Играет сейчас' },
  { hash: '#playlists', title: 'Плейлисты' },
  { hash: '#recs', title: 'Рекомендации' }
];
function renderNav() {
  const cur = location.hash || '#my';
  navTop.textContent = '';
  for (const m of MENU) {
    const active = cur === m.hash || cur.startsWith(m.hash + '/') || (m.hash === '#playlists' && cur.startsWith('#playlist/')) || (m.hash === '#my' && cur === '#my/playlists');
    navTop.append(h('li', null, h('a.page-navigation-item' + (active ? '.active' : ''), { href: m.hash, text: m.title })));
  }
  navSections.querySelectorAll('a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === cur));
  $('#nav-settings').classList.toggle('active', cur === '#settings' || cur === '#diag');
}

async function loadSectionsNav() {
  try {
    if (!sectionsCache) sectionsCache = await api.catalogSections();
    navSections.textContent = '';
    for (const s of sectionsCache.sections) {
      navSections.append(h('li', null, h('a.page-navigation-item', { href: '#section/' + encodeURIComponent(s.id), text: s.title })));
    }
    $('#nav-caption').style.display = sectionsCache.sections.length ? '' : 'none';
    renderNav();
  } catch (e) {
    $('#nav-caption').style.display = 'none';
  }
}

// ---------- помощники страниц ----------
function page(title, ...children) {
  content.textContent = '';
  content.scrollTop = 0;
  if (title) content.append(h('h1.indent-block', { text: title }));
  content.append(...children);
}
const loadingBox = () => h('div.vkm-loading-box', null, h('div.vkm-spinner'), 'Загрузка…');
function errorBox(e, retry) {
  return h('div.track-list-error-loading.indent-block', null, h('p', { text: 'Произошла ошибка: ' + errorText(e) }),
    retry ? h('button.btn.btn-general.btn-sm', { text: 'Попробовать ещё', onclick: retry }) : null);
}
function toolbar(...btns) { return h('div.indent-block.vkm-toolbar', null, ...btns.filter(Boolean)); }
function btn(text, onclick, primary, ic) {
  return h('button.btn.btn-sm' + (primary ? '.btn-general' : '.btn-default'), { type: 'button', onclick }, ic ? icon(ic) : null, ic ? ' ' : '', text);
}
const playAll = (tracks, source, shuffle, myMusic) => {
  const list = tracks.filter(t => !t.restricted && !(myMusic && library.isDeleted(t)));
  if (!list.length) { showMessage('Нет доступных треков'); return; }
  if (shuffle && !(player.state && player.state.shuffle)) player.send('shuffle');
  if (!shuffle && player.state && player.state.shuffle) player.send('shuffle');
  player.send('playList', { tracks: list, index: shuffle ? Math.floor(Math.random() * list.length) : 0, source });
};
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); showMessage(errorText(e)); } };

// Блоки каталога (поиск, подборки)
function renderBlocks(blocks, source) {
  const out = [];
  for (const b of blocks) {
    if (b.type === 'tracks') {
      out.push(h('div.search-results-block', null,
        b.title ? h('h3.search-network-subtitle.indent-block', null, b.title, ' ', h('a.vkm-link', { href: '#', text: 'слушать', onclick: e => { e.preventDefault(); playAll(b.items, b.title || source); } })) : null,
        trackList(b.items, { source: b.title || source })));
    } else if (b.type === 'playlists') {
      out.push(h('div', null, b.title ? h('h3.search-network-subtitle.indent-block', { text: b.title }) : null,
        playlistTiles(b.items, { onOpen: openPlaylist })));
    }
  }
  if (!out.length) out.push(h('p.indent-block', { text: 'Ничего не найдено.' }));
  return out;
}

function plId(pl) { return [pl.owner_id, pl.id, pl.access_key].filter(Boolean).join('_'); }
const playlistStore = new Map();
function openPlaylist(pl) { playlistStore.set(plId(pl), pl); location.hash = '#playlist/' + plId(pl); }

// ---------- страницы ----------
async function pageMy(sub) {
  const tabs = h('ul.nav-tabs', null,
    h('li' + (sub !== 'playlists' ? '.active' : ''), null, h('a', { href: '#my', text: 'Треки' })),
    h('li' + (sub === 'playlists' ? '.active' : ''), null, h('a', { href: '#my/playlists', text: 'Плейлисты' })));
  if (sub === 'playlists') return pagePlaylists(tabs);
  const body = h('div', null, loadingBox());
  page('Моя музыка', tabs, body);
  const token = renderToken;
  let filter = '';
  const draw = () => {
    if (token !== renderToken) return;
    const all = library.tracks || [];
    body.textContent = '';
    const filterInput = h('input.form-control.vkm-filter', { type: 'search', placeholder: 'Поиск в моей музыке', value: filter });
    // Фильтр срабатывает через 150 мс после последней буквы и только прячет/показывает готовые строки
    let filterTimer = null;
    filterInput.addEventListener('input', () => { clearTimeout(filterTimer); filterTimer = setTimeout(() => { filter = filterInput.value; applyFilter(); }, 150); });
    const count = h('span.vkm-count');
    const listBox = h('div');
    const hay = all.map(t => (t.artist + ' ' + t.title).toLowerCase());
    let visible = all;
    listBox.append(trackList(all, {
      source: 'Моя музыка', myMusic: true,
      removable: () => true, removeTitle: 'Удалить из «Моей музыки»',
      onRemove: t => library.remove(t),
      currentList: () => visible,
      emptyText: 'В «Моей музыке» пока нет треков. Найдите что-нибудь через поиск и нажмите «+».'
    }));
    const rows = [...listBox.querySelectorAll('.track-list-item')];
    const noMatch = h('div.track-list-empty-text', { style: { display: 'none' } }, h('p', { text: 'Ничего не найдено.' }));
    const more = library.next ? h('p.search-results-more', null, h('a', { href: '#', text: 'Показать ещё…', onclick: guard(async e => { e.preventDefault(); e.target.textContent = 'Загрузка…'; await library.loadMore(); }) })) : null;
    listBox.append(noMatch);
    if (more) listBox.append(more);
    const applyFilter = () => {
      const q2 = filter.toLowerCase();
      visible = [];
      rows.forEach((li, i) => { const on = !q2 || hay[i].includes(q2); li.style.display = on ? '' : 'none'; if (on) visible.push(all[i]); });
      noMatch.style.display = q2 && all.length && !visible.length ? '' : 'none';
      if (more) more.style.display = q2 ? 'none' : '';
      count.textContent = `${visible.length} ${plural(visible.length, 'трек', 'трека', 'треков')}` + (library.next ? '+' : '');
    };
    const drawList = applyFilter;
    body.append(toolbar(
      btn('Слушать все', () => playAll(library.tracks || [], 'Моя музыка', false, true), true, 'play'),
      btn('Перемешать', () => playAll(library.tracks || [], 'Моя музыка', true, true), false, 'random'),
      btn('Обновить', guard(async () => { await library.load(true); shownLen = library.tracks.length; draw(); }), false, 'refresh'),
      filterInput, count), listBox);
    drawList();
  };
  let shownLen = -1;
  const off = onLeave(library.on(w => {
    if (w !== 'tracks') return;
    if (token !== renderToken) { off(); return; }
    // полная перерисовка только при изменении состава; удаление/восстановление обновляет строки на месте
    if ((library.tracks || []).length !== shownLen) { shownLen = (library.tracks || []).length; draw(); }
  }));
  try { await library.load(); shownLen = (library.tracks || []).length; draw(); }
  catch (e) { if (e.notLoggedIn) return showLogin(); body.textContent = ''; body.append(errorBox(e, () => route())); }
}

async function pagePlaylists(tabs) {
  const body = h('div', null, loadingBox());
  page(tabs ? 'Моя музыка' : 'Плейлисты', tabs || '', body);
  const token = renderToken;
  const draw = () => {
    if (token !== renderToken) return;
    body.textContent = '';
    const pls = library.playlists || [];
    body.append(toolbar(
      btn('Создать плейлист', guard(async () => {
        const title = await promptDialog('Новый плейлист', '', 'Название');
        if (title) { await library.createPlaylist(title); showMessage(`Плейлист «${title}» создан`, 'info'); }
      }), true, 'plus'),
      btn('Обновить', guard(() => library.loadPlaylists(true)), false, 'refresh')));
    if (!pls.length) { body.append(h('p.indent-block', { text: 'Плейлистов пока нет.' })); return; }
    const mine = pls.filter(p => p.mine), other = pls.filter(p => !p.mine);
    const tools = pl => [
      pl.mine ? h('span.glyphicon.glyphicon-pencil', { title: 'Переименовать', onclick: guard(async e => { e.stopPropagation(); await renamePlaylistFlow(pl); }) }) : null,
      ' ',
      h('span.glyphicon.glyphicon-trash', { title: pl.mine ? 'Удалить плейлист' : 'Убрать из моих плейлистов', onclick: guard(async e => {
        e.stopPropagation();
        if (!await confirmDialog(pl.mine ? 'Удалить плейлист?' : 'Убрать плейлист?', `«${pl.title}»` + (pl.mine ? ' будет удалён из VK.' : ' пропадёт из вашего списка.'), pl.mine ? 'Удалить' : 'Убрать')) return;
        await api.deletePlaylist(pl);
        library.playlists = library.playlists.filter(x => x !== pl);
        library.changed('playlists');
      }) })
    ];
    if (mine.length) body.append(h('h3.search-network-subtitle.indent-block', { text: 'Мои плейлисты' }), playlistTiles(mine, { onOpen: openPlaylist, tools }));
    if (other.length) body.append(h('h3.search-network-subtitle.indent-block', { text: 'Добавленные' }), playlistTiles(other, { onOpen: openPlaylist, tools }));
  };
  const off = onLeave(library.on(w => { if (w === 'playlists') { if (token !== renderToken) off(); else draw(); } }));
  try { await library.loadPlaylists(); draw(); }
  catch (e) { if (e.notLoggedIn) return showLogin(); body.textContent = ''; body.append(errorBox(e, () => route())); }
}

async function pagePlaylist(id) {
  let pl = playlistStore.get(id) || (library.playlists || []).find(p => plId(p) === id);
  const [owner_id, pid, access_key] = id.split('_');
  if (!pl) {
    pl = { owner_id: +owner_id, id: +pid, access_key: access_key || '', key: `${owner_id}_${pid}`, title: 'Плейлист', count: 0, cover: '' };
    try {
      const auth = await ensureAuth();
      const r = await call('audio.getPlaylistById', { owner_id, playlist_id: pid, access_key: access_key || undefined });
      const p = r.playlist || r;
      const { normPlaylist } = await import('./vk.js');
      pl = normPlaylist(p, auth.user_id);
    } catch (e) { if (e.notLoggedIn) return showLogin(); }
  }
  const body = h('div', null, loadingBox());
  const cover = h('div.tile__cover.vkm-pl-cover');
  if (pl.cover) setBg(cover, pl.cover);
  const titleEl = h('h1', { text: pl.title });
  const sub = h('p.vkm-pl-sub', { text: pl.subtitle || '' });
  const head = h('div.indent-block.vkm-pl-head', null, cover, h('div', null, titleEl, sub, h('div.vkm-pl-buttons')));
  page('', head, body);
  const token = renderToken;
  let tracks = [];
  const drawButtons = () => {
    const box = head.querySelector('.vkm-pl-buttons');
    box.textContent = '';
    box.append(
      btn('Слушать', () => playAll(tracks, pl.title), true, 'play'),
      btn('Перемешать', () => playAll(tracks, pl.title, true), false, 'random'),
      btn('В очередь', () => player.send('enqueue', { tracks: tracks.filter(t => !t.restricted) }), false, 'list'));
    if (pl.mine) {
      box.append(btn('Переименовать', guard(async () => { if (await renamePlaylistFlow(pl)) titleEl.textContent = pl.title; }), false, 'pencil'),
        btn('Удалить', guard(async () => {
          if (!await confirmDialog('Удалить плейлист?', `«${pl.title}» будет удалён из VK.`, 'Удалить')) return;
          await api.deletePlaylist(pl);
          if (library.playlists) library.playlists = library.playlists.filter(x => x.key !== pl.key);
          library.changed('playlists');
          location.hash = '#playlists';
        }), false, 'trash'));
    } else if (!(library.playlists || []).some(x => x.key === pl.key || (x.original && `${x.original.owner_id}_${x.original.playlist_id}` === pl.key))) {
      box.append(btn('Добавить к себе', guard(async () => {
        await api.followPlaylist(pl);
        showMessage(`Плейлист «${pl.title}» добавлен в ваши плейлисты`, 'info');
        await library.loadPlaylists(true); drawButtons();
      }), false, 'plus'));
    }
  };
  drawButtons();
  try {
    await library.loadPlaylists().catch(() => {});
    tracks = await api.playlistTracks(pl);
    if (token !== renderToken) return;
    drawButtons();
    const dur = tracks.reduce((s, t) => s + (t.duration || 0), 0);
    sub.textContent = [pl.subtitle, `${tracks.length} ${plural(tracks.length, 'трек', 'трека', 'треков')}`, dur ? fmtTime(dur) : ''].filter(Boolean).join(' · ');
    body.textContent = '';
    const draw = () => {
      body.textContent = '';
      body.append(trackList(tracks, {
        source: pl.title,
        removable: pl.mine ? () => true : null,
        removeTitle: 'Убрать из плейлиста',
        onRemove: async t => {
          await api.removeFromPlaylist(pl, t);
          tracks = tracks.filter(x => x !== t);
          pl.count = tracks.length;
          showMessage(`«${t.title}» убран из плейлиста`, 'info');
          draw();
        },
        emptyText: 'В плейлисте нет треков.'
      }));
    };
    draw();
  } catch (e) { if (e.notLoggedIn) return showLogin(); body.textContent = ''; body.append(errorBox(e, () => route())); }
}

async function pageSearch(q) {
  $('#search-input').value = q;
  if (!q) { page('Поиск музыки', h('p.indent-block', { text: 'Введите название трека, альбома или исполнителя.' })); return; }
  rememberQuery(q);
  const body = h('div', null, loadingBox());
  page('', h('div.indent-block', null, h('h1.search-title', { text: 'Поиск музыки' }), h('p.search-subtitle', null, 'Результаты по запросу «', h('b', { text: q }), '»')), body);
  const token = renderToken;
  try {
    await library.load().catch(() => {});
    let res = await api.search(q);
    if (token !== renderToken) return;
    body.textContent = '';
    body.append(...renderBlocks(res.blocks, 'Поиск: ' + q));
    const more = () => {
      if (!res.next) return;
      const p = h('p.search-results-more', null, h('a', { href: '#', text: 'Показать ещё…', onclick: guard(async e => {
        e.preventDefault(); e.target.textContent = 'Загрузка…';
        res = await api.search(q, res.next);
        p.remove();
        body.append(...renderBlocks(res.blocks, 'Поиск: ' + q));
        more();
      }) }));
      body.append(p);
    };
    more();
  } catch (e) { if (e.notLoggedIn) return showLogin(); body.textContent = ''; body.append(errorBox(e, () => route())); }
}

async function pageSection(id, title) {
  const body = h('div', null, loadingBox());
  page(title || '', body);
  const token = renderToken;
  try {
    await library.load().catch(() => {});
    if (!sectionsCache) sectionsCache = await api.catalogSections();
    const sid = id || sectionsCache.defaultId;
    const meta = sectionsCache.sections.find(s => s.id === sid);
    let sec = sid === sectionsCache.defaultId && sectionsCache.first && sectionsCache.first.blocks.length ? sectionsCache.first : await api.section(sid);
    if (token !== renderToken) return;
    content.querySelector('h1') || content.prepend(h('h1.indent-block', { text: (meta && meta.title) || sec.title || 'Подборка' }));
    body.textContent = '';
    body.append(...renderBlocks(sec.blocks, (meta && meta.title) || 'Подборка'));
    const more = () => {
      if (!sec.next_from) return;
      const p = h('p.search-results-more', null, h('a', { href: '#', text: 'Показать ещё…', onclick: guard(async e => {
        e.preventDefault(); e.target.textContent = 'Загрузка…';
        sec = await api.section(sid, sec.next_from);
        p.remove(); body.append(...renderBlocks(sec.blocks, (meta && meta.title) || 'Подборка')); more();
      }) }));
      body.append(p);
    };
    more();
  } catch (e) { if (e.notLoggedIn) return showLogin(); body.textContent = ''; body.append(errorBox(e, () => route())); }
}

function pageNowPlaying() {
  const cover = h('div.tile__cover.vkm-np-cover');
  const title = h('h1.vkm-np-title'), artist = h('p.vkm-np-artist'), src = h('p.vkm-np-source');
  const actions = h('div.vkm-pl-buttons');
  const listBox = h('div');
  page('', h('div.indent-block.vkm-pl-head', null, cover, h('div', null, title, artist, src, actions)), h('h3.search-network-subtitle.indent-block', { text: 'Очередь воспроизведения' }), listBox);
  const token = renderToken;
  let lastSig = '';
  const draw = (type, st) => {
    if (token !== renderToken || !st) return;
    const t = st.current;
    const sig = (t ? t.key : '') + '|' + st.queue.map(x => x.key).join(',');
    if (sig === lastSig && type !== 'force') return;
    lastSig = sig;
    setBg(cover, t && t.cover || '');
    title.textContent = t ? t.title : 'Ничего не играет';
    artist.textContent = t ? t.artist : 'Выберите трек в «Моей музыке», плейлисте или через поиск.';
    src.textContent = st.source ? 'Источник: ' + st.source : '';
    actions.textContent = '';
    if (t) {
      const add = btn('Действия', e => trackMenu(e.currentTarget, t), true, 'plus');
      actions.append(add, btn('Найти исполнителя', () => { location.hash = '#search/' + encodeURIComponent(t.artist); }, false, 'search'));
    }
    listBox.textContent = '';
    listBox.append(trackList(st.queue, { source: st.source, emptyText: 'Очередь пуста.' }));
  };
  const off = onLeave(player.on((type, st) => { if (token !== renderToken) { off(); return; } if (type === 'state') draw(type, st); }));
}

async function pageSettings() {
  const acc = h('div', null, loadingBox());
  const { settings = {} } = await chrome.storage.local.get('settings');
  const strict = h('input', { type: 'checkbox', checked: settings.strictNetwork !== false });
  strict.addEventListener('change', async () => {
    const { settings: cur = {} } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...cur, strictNetwork: strict.checked } });
    chrome.runtime.sendMessage({ target: 'bg-query', q: 'cmd', msg: { cmd: 'settingsChanged' } });
    showMessage('Настройка сохранена', 'info');
  });
  page('Настройки',
    h('div.indent-block.settings-section', null, h('h2.settings-section-title', { text: 'Аккаунт ВКонтакте' }), acc),
    h('div.indent-block.settings-section', null, h('h2.settings-section-title', { text: 'Защита' }),
      h('div.checkbox', null, h('label', null, strict, ' Строгий режим сети: плеер обращается только к серверам VK и его CDN, всё остальное (включая рекламу и счётчики) блокируется')),
      h('p.vkm-hint', { text: 'Реклама в аудио ВКонтакте вставляется плеером сайта vk.com. Этот плеер воспроизводит поток трека напрямую, поэтому рекламы в нём нет. Рекламные домены VK/Mail.ru заблокированы всегда.' })),
    h('div.indent-block.settings-section', null, h('h2.settings-section-title', { text: 'Тема' }),
      h('div.vkm-toolbar', null, ...[['auto', 'Как в браузере'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, t]) => btn(t, () => { window.uiTheme.set(k); route(); }, window.uiTheme.get() === k)))),
    h('div.indent-block.settings-section', null, h('h2.settings-section-title', { text: 'Горячие клавиши' }),
      h('p', { text: 'Медиаклавиши клавиатуры (играть/пауза, следующий, предыдущий) работают по умолчанию. Назначить другие сочетания можно на странице настроек быстрых клавиш Chrome.' }),
      btn('Открыть настройки клавиш', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }), false, 'cog')),
    h('div.indent-block.settings-section', null, h('h2.settings-section-title', { text: 'Диагностика' }),
      h('p', { text: 'Если что-то не работает, откройте диагностику: она проверит вход и каждый метод API и покажет журнал ошибок.' }),
      btn('Открыть диагностику', () => { location.hash = '#diag'; }, false, 'wrench')));
  try {
    me = me || await api.me();
    acc.textContent = '';
    acc.append(h('div.vkm-account', null, me.photo ? h('img', { src: me.photo, alt: '' }) : null,
      h('div', null, h('b', { text: me.name }), h('br'), h('span.vkm-hint', { text: `id${me.id} · вход через ${me.domain}` }))),
      h('div.vkm-toolbar', null,
        btn('Обновить вход', guard(async () => { await login(true, true); me = null; showMessage('Вход обновлён', 'info'); route(); }), false, 'refresh'),
        btn('Выйти из плеера', guard(async () => { await logout(); me = null; location.hash = '#my'; showLogin(); }), false, 'log-out')),
      h('p.vkm-hint', { text: 'Плеер использует вход, выполненный в этом браузере на сайте ВКонтакте. «Выйти из плеера» удаляет только сохранённый токен плеера; чтобы выйти из VK полностью, выйдите на сайте.' }));
  } catch (e) {
    acc.textContent = '';
    acc.append(h('p', { text: 'Вход не выполнен: ' + errorText(e) }), btn('Войти', () => showLogin(), true));
  }
}

async function pageDiag() {
  const out = h('table.table.vkm-diag');
  const logBox = h('pre.vkm-log');
  const run = async () => {
    out.textContent = '';
    const row = (name) => { const td = h('td', { text: '…' }); out.append(h('tr', null, h('th', { text: name }), td)); return td; };
    const check = async (name, fn) => {
      const td = row(name);
      const t0 = performance.now();
      try { const r = await fn(); td.textContent = '✔ ' + (r || 'работает') + ` (${Math.round(performance.now() - t0)} мс)`; td.className = 'ok'; }
      catch (e) { td.textContent = '✘ ' + errorText(e) + (e.code ? ` [код ${e.code}]` : ''); td.className = 'fail'; }
    };
    await check('Вход (web_token)', async () => { const a = await login(true, true); return `id${a.user_id}, ${a.domain}, токен до ${new Date(a.expires * 1000).toLocaleTimeString()}`; });
    await check('users.get', async () => (await api.me()).name);
    api.myStrategy = null;
    await check('Моя музыка', async () => { const r = await api.myTracks(null); return `первая страница: ${r.items.length} ${plural(r.items.length, "трек", "трека", "треков")}, способ: ${api.myStrategy}`; });
    await check('Ссылки на поток', async () => {
      const r = library.tracks && library.tracks.length ? library.tracks : (await api.myTracks(null)).items;
      const t = r.find(x => !x.restricted);
      if (!t) return 'нет треков для проверки';
      const [full] = await api.getById([t.access_key ? `${t.key}_${t.access_key}` : t.key]);
      if (!full || !full.url) throw new Error('VK не отдал ссылку на поток');
      return new URL(full.url).hostname + (full.url.includes('.m3u8') ? ' (HLS)' : ' (mp3)');
    });
    await check('Поиск (catalog.getAudioSearch)', async () => { const r = await api.search('музыка'); return r.blocks.reduce((n, b) => n + b.items.length, 0) + ' результатов'; });
    await check('Плейлисты', async () => (await api.playlists()).length + ' плейлистов');
    await check('Подборки (catalog.getAudio)', async () => (await api.catalogSections()).sections.length + ' разделов');
    const bg = await chrome.runtime.sendMessage({ target: 'bg-query', q: 'diag' });
    out.append(h('tr', null, h('th', { text: 'Фоновый проигрыватель' }), h('td', { text: `правил сети: ${bg.rules}, offscreen: ${bg.offscreen ? 'запущен' : 'не запущен'}, в очереди: ${bg.state.queue.length}` })));
    logBox.textContent = [...bg.log, ...getDiagLog()].map(l => `[${l.t}] ${l.kind}: ${l.text}`).join('\n') || 'Журнал пуст.';
  };
  page('Диагностика', h('div.indent-block', null,
    h('p', { text: 'Проверка обращается только к серверам VK. Ничего не меняет в вашей музыке.' }),
    btn('Проверить ещё раз', guard(run), true, 'refresh'), out,
    h('h3.search-network-subtitle', { text: 'Журнал' }), logBox,
    btn('Скопировать отчёт', () => {
      const txt = [...out.querySelectorAll('tr')].map(tr => tr.innerText.replace('\t', ': ')).join('\n') + '\n\n' + logBox.textContent;
      navigator.clipboard.writeText(txt).then(() => showMessage('Отчёт скопирован', 'info'));
    }, false, 'copy')));
  run();
}

// ---------- вход ----------
function showLogin() {
  page('Вход во ВКонтакте',
    h('div.indent-block.vkm-login', null,
      h('p', { text: 'Плеер работает с вашим аккаунтом ВКонтакте через вход, уже выполненный в этом браузере — пароль плееру не нужен и никуда не передаётся.' }),
      h('ol', null,
        h('li', { text: 'Откройте сайт ВКонтакте и войдите в аккаунт (если ещё не вошли).' }),
        h('li', { text: 'Вернитесь сюда и нажмите «Я вошёл — проверить».' })),
      h('div.vkm-toolbar', null,
        btn('Открыть vk.ru', () => chrome.tabs.create({ url: 'https://vk.ru/' }), false, 'new-window'),
        btn('Открыть vk.com', () => chrome.tabs.create({ url: 'https://vk.com/' }), false, 'new-window'),
        btn('Я вошёл — проверить', guard(async () => {
          try { await login(true, true); showMessage('Вход выполнен', 'info'); sectionsCache = null; library.tracks = null; loadSectionsNav(); route(); }
          catch (e) { showMessage(e.notLoggedIn ? 'Вход не найден. Убедитесь, что вы вошли на vk.ru или vk.com в этом браузере.' : errorText(e)); }
        }), true, 'ok'))));
}

// ---------- поиск ----------
const HISTORY_KEY = 'search_history';
async function rememberQuery(q) {
  const { [HISTORY_KEY]: hist = [] } = await chrome.storage.local.get(HISTORY_KEY);
  const next = [q, ...hist.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 15);
  await chrome.storage.local.set({ [HISTORY_KEY]: next });
  fillHistory(next);
}
function fillHistory(list) {
  const dl = $('#search-history'); dl.textContent = '';
  list.forEach(q => dl.append(h('option', { value: q })));
}
chrome.storage.local.get(HISTORY_KEY).then(r => fillHistory(r[HISTORY_KEY] || []));
$('#search-form').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('#search-input').value.trim();
  if (q) location.hash = '#search/' + encodeURIComponent(q);
});
$('#search-clear').addEventListener('click', () => { $('#search-input').value = ''; $('#search-input').focus(); });

// ---------- маршрутизация ----------
async function route() {
  renderToken++;
  while (leaveHandlers.length) { try { leaveHandlers.pop()(); } catch (e) {} }
  const hash = location.hash || '#my';
  renderNav();
  const [name, ...rest] = hash.slice(1).split('/');
  const arg = decodeURIComponent(rest.join('/'));
  if (name !== 'settings' && name !== 'diag') {
    const auth = await getAuth();
    if (!auth) {
      try { await ensureAuth(); } catch (e) { if (e.notLoggedIn) return showLogin(); }
    }
  }
  switch (name) {
    case 'my': return pageMy(arg);
    case 'playlists': return pagePlaylists(null);
    case 'playlist': return pagePlaylist(arg);
    case 'search': return pageSearch(arg);
    case 'recs': return pageSection(null, 'Рекомендации');
    case 'section': return pageSection(arg);
    case 'nowplaying': return pageNowPlaying();
    case 'settings': return pageSettings();
    case 'diag': return pageDiag();
    default: location.hash = '#my';
  }
}
window.addEventListener('hashchange', route);
onAuthChange(a => { me = null; if (!a) { library.tracks = null; library.playlists = null; } });

// Горячие клавиши внутри окна
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); player.send('toggle'); }
  else if (e.key === 'ArrowRight' && e.ctrlKey) player.send('next');
  else if (e.key === 'ArrowLeft' && e.ctrlKey) player.send('prev');
  else if (e.key === '/' || (e.key === 'f' && e.ctrlKey)) { e.preventDefault(); $('#search-input').focus(); }
});

route().then(() => getAuth()).then(a => { if (a) loadSectionsNav(); });
void DOMAINS;
