// Правая панель: плеер и список «Сейчас играет» / «Недавние» (разметка Амиго.Музыки).
import { h, icon, player, fmtTime, setBg } from './core.js';
import { trackMenu, library } from './library.js';

const PLAY_SVG = '<svg class="play-pause-button-icon" xmlns="http://www.w3.org/2000/svg" viewBox="-3 0 27 30" shape-rendering="geometricPrecision"><path class="play-pause-button-control" d="M4 4v22l9-6V10zm9 6v10l8-5z" filter="url(#shadow-filter)"/></svg>';
const PAUSE_D = 'M07,04 L07,26 L07,26 L07,04 Z M14,04 L14,26 L14,26 L14,04 Z';
const PLAY_D = 'M04,04 L04,26 L13,20 L13,10 Z M13,10 L13,20 L21,15 L21,15 Z';

export function buildAside(root, { compact = false, onInfo } = {}) {
  const bgImage = h('div.player-background.player-background-image');
  const bgAlbum = h('div.player-background.player-background-image-album');
  const playBtn = h('button.play-pause-button', { html: PLAY_SVG, title: 'Играть / пауза', onclick: e => { e.stopPropagation(); player.send('toggle'); } });
  const prevBtn = h('button.player-control-rewind.player-prev', { title: 'Предыдущий', onclick: () => player.send('prev') }, icon('backward'));
  const nextBtn = h('button.player-control-rewind.player-next', { title: 'Следующий', onclick: () => player.send('next') }, icon('forward'));
  const titleEl = h('a', { href: '#nowplaying', title: 'Играет сейчас' });
  const artistEl = h('div.player-track-info-artist');
  const posEl = h('time.player-timing-position', { text: '0:00' });
  const durEl = h('time.player-timing-duration', { text: '0:00' });
  const addAction = h('span.player-track-action.player-track-action-add', { title: 'Добавить в «Мою музыку» или плейлист' }, h('i.musicicon.musicicon-add'));
  addAction.addEventListener('click', e => { e.stopPropagation(); const t = player.current; if (t) trackMenu(addAction, t); });
  const infoAction = h('span.player-track-action.player-track-action-info', { title: compact ? 'Открыть большой плеер' : 'Играет сейчас' }, h('i.musicicon.musicicon-info'));
  infoAction.addEventListener('click', e => { e.stopPropagation(); onInfo ? onInfo() : (location.hash = '#nowplaying'); });

  const volIconUp = icon('volume-up'), volIconDown = icon('volume-down'), volIconOff = icon('volume-off');
  const volLabel = h('label.player-control.player-volume', { title: 'Без звука', onclick: e => { e.preventDefault(); player.send('mute'); } }, volIconUp, volIconDown, volIconOff);
  const volRange = h('input.player-slider', { type: 'range', min: 0, max: 1, step: 0.01 });
  const volProg = h('progress.player-slider-progress', { min: 0, max: 1 });
  volRange.addEventListener('input', () => { volProg.value = volRange.value; player.send('volume', { volume: +volRange.value }); });
  const repeatLbl = h('label.player-control.player-repeat', { title: 'Повтор трека', onclick: e => { e.preventDefault(); player.send('repeat'); } }, icon('repeat'));
  const shuffleLbl = h('label.player-control.player-random', { title: 'Случайный порядок', onclick: e => { e.preventDefault(); player.send('shuffle'); } }, icon('random'));
  const seekRange = h('input.player-slider', { type: 'range', min: 0, max: 100, step: 0.05, value: 0 });
  const seekProg = h('progress.player-slider-progress', { min: 0, max: 100, value: 0 });
  const bufProg = h('progress.player-slider-progress.vkm-buffer', { min: 0, max: 1, value: 0 });
  let seeking = false;
  seekRange.addEventListener('input', () => { seeking = true; seekProg.value = seekRange.value; const st = player.state; if (st) posEl.textContent = fmtTime(st.duration * seekRange.value / 100); });
  seekRange.addEventListener('change', () => { const st = player.state; seeking = false; if (st && st.duration) player.send('seek', { time: st.duration * seekRange.value / 100 }); });

  const playerEl = h('div.player', null,
    bgImage, h('div.player-background.player-background-dots'), h('div.player-background.player-background-shadow'),
    h('div.player-background.player-background-image-album-shadow'), bgAlbum,
    h('div.player-content', null,
      h('div.player-track-actions', null, addAction, ' ', infoAction),
      h('div.player-controls', null, prevBtn, ' ', playBtn, ' ', nextBtn),
      h('div.player-track-info', null, h('div.player-track-info-name', null, titleEl), artistEl),
      h('div.player-timing-block', null,
        h('div.player-timing-left', null, posEl, h('span', { html: '&nbsp;/&nbsp;' }), durEl),
        h('div.player-volume-block', null, volLabel, h('div.player-slider-container.player-volume-slider', null, volRange, volProg)),
        h('div.player-timing-right', null, repeatLbl, ' ', shuffleLbl)),
      h('div.player-seek-block', null, h('div.player-slider-container', null, seekRange, bufProg, seekProg))));

  // ----- список -----
  let tab = 'queue';
  const tabQueue = h('button.musicbox-list-action.musicbox-list-action-current', { text: 'Сейчас играет', onclick: () => { tab = 'queue'; renderList(true); } });
  const tabHistory = h('button.musicbox-list-action.musicbox-list-action-queue', { text: 'Недавние', onclick: () => { tab = 'history'; renderList(true); } });
  const list = h('ol.musicbox-track-list');
  const empty = h('p.indent-block.musicbox-list-message');
  const listBox = h('div.musicbox-list.custom-scrollbar', null, empty, list);
  const actions = h('div.musicbox-list-actions-list');
  const musicbox = h('div.musicbox', null, h('div.musicbox-list-actions.musicbox-list-actions-tabs', null, tabQueue, tabHistory), listBox, actions);

  root.append(playerEl, musicbox);

  // Список пересоздаётся только когда изменилась сама очередь/история (версия от фона);
  // смена трека, пауза и недоступные треки лишь переключают классы у готовых строк.
  let lastSig = '';
  let rows = [];
  const curItems = () => { const st = player.state || { queue: [], history: [] }; return tab === 'queue' ? st.queue : st.history; };
  list.addEventListener('click', e => {
    const li = e.target.closest('li[data-index]'); if (!li) return;
    const st = player.state; if (!st) return;
    const i = +li.dataset.index, items = curItems(), t = items[i]; if (!t) return;
    if (e.target.closest('.remove')) { e.stopPropagation(); tab === 'queue' ? player.send('removeFromQueue', { index: i }) : player.send('enqueue', { tracks: [t] }); return; }
    const isCur = tab === 'queue' ? i === st.pos : st.current && t.key === st.current.key;
    if (tab === 'queue') { if (isCur) player.send('toggle'); else player.send('playIndex', { index: i }); }
    else player.send('playList', { tracks: st.history, index: i, source: 'Недавние' });
  });
  list.addEventListener('dragstart', e => { const li = e.target.closest('li[data-index]'); if (!li || tab !== 'queue') return; e.dataTransfer.setData('text/vkm-index', li.dataset.index); li.classList.add('vkm-dragging'); });
  list.addEventListener('dragend', e => { const li = e.target.closest('li'); if (li) li.classList.remove('vkm-dragging'); });
  list.addEventListener('dragover', e => { const li = e.target.closest('li[data-index]'); if (!li || tab !== 'queue') return; e.preventDefault(); li.classList.add('vkm-dragover'); });
  list.addEventListener('dragleave', e => { const li = e.target.closest('li'); if (li) li.classList.remove('vkm-dragover'); });
  list.addEventListener('drop', e => {
    const li = e.target.closest('li[data-index]'); if (!li || tab !== 'queue') return;
    e.preventDefault(); li.classList.remove('vkm-dragover');
    const from = +e.dataTransfer.getData('text/vkm-index'), to = +li.dataset.index;
    if (!isNaN(from) && from !== to) player.send('moveInQueue', { from, to });
  });

  function markRows(st, scroll) {
    const cur = st.current ? st.current.key : null;
    let sel = null;
    rows.forEach((li, i) => {
      const t = curItems()[i]; if (!t) return;
      const isCur = tab === 'queue' ? i === st.pos : t.key === cur;
      li.classList.toggle('selected', isCur);
      li.classList.toggle('played', isCur && !!st.playing);
      li.classList.toggle('disconnected', !!(st.unavailable && st.unavailable[t.key]));
      if (isCur) sel = li;
    });
    if (sel && scroll) requestAnimationFrame(() => sel.scrollIntoView({ block: 'nearest' }));
  }

  function renderList(force) {
    const st = player.state || { queue: [], history: [] };
    tabQueue.classList.toggle('active', tab === 'queue');
    tabHistory.classList.toggle('active', tab === 'history');
    const items = curItems();
    const sig = tab + '|' + (tab === 'queue' ? st.qVer : st.hVer) + '|' + items.length;
    if (!force && sig === lastSig) {
      const posSig = (st.current ? st.current.key : '') + '|' + st.pos + '|' + st.playing;
      const moved = posSig.split('|')[0] !== (renderList.lastCur || '');
      renderList.lastCur = posSig.split('|')[0];
      markRows(st, moved);
      return;
    }
    lastSig = sig;
    renderList.lastCur = st.current ? st.current.key : '';
    list.textContent = '';
    empty.textContent = items.length ? '' : (tab === 'queue' ? 'Список воспроизведения пуст. Выберите трек в «Моей музыке» или найдите что-нибудь.' : 'Здесь появятся треки, которые вы слушали.');
    empty.style.display = items.length ? 'none' : '';
    const frag = document.createDocumentFragment();
    rows = items.map((t, i) => {
      const li = h('li.musicbox-track-list-item', { 'data-key': t.key, 'data-index': String(i), title: `${t.artist} — ${t.title}`, draggable: tab === 'queue' ? 'true' : null },
        h('i.musicbox-track-list-icon.remove.glyphicon.glyphicon-' + (tab === 'queue' ? 'remove' : 'plus'), { title: tab === 'queue' ? 'Убрать из очереди' : 'Добавить в очередь' }),
        h('i.musicbox-track-list-icon.play.glyphicon.glyphicon-play'),
        h('i.musicbox-track-list-icon.pause.glyphicon.glyphicon-pause'),
        h('span.name', { text: t.title }), h('br'), h('span.artist', { text: t.artist || ' ' }));
      frag.append(li);
      return li;
    });
    list.append(frag);
    actions.textContent = '';
    if (tab === 'queue' && items.length) {
      actions.append(h('button.musicbox-list-action', { onclick: () => player.send('clearQueue') }, icon('trash'), ' Очистить'));
      if (st.source) actions.append(h('span.vkm-source', { text: st.source, title: st.source }));
    } else if (tab === 'history' && items.length) {
      actions.append(h('button.musicbox-list-action', { onclick: () => player.send('clearHistory') }, icon('trash'), ' Очистить историю'));
    }
    markRows(st, force !== true);
  }

  let lastCover = null, lastPlayIcon = null;
  function render(type, st) {
    if (!st) return;
    const t = st.current;
    const dis = !t;
    playerEl.classList.toggle('has-image', !!(t && t.cover));
    if ((t && t.cover || '') !== lastCover) { lastCover = t && t.cover || ''; setBg(bgImage, lastCover); setBg(bgAlbum, lastCover); }
    titleEl.textContent = t ? t.title : 'Ничего не играет';
    artistEl.textContent = t ? t.artist : '';
    durEl.textContent = fmtTime(st.duration || (t && t.duration));
    if (!seeking) {
      posEl.textContent = fmtTime(st.time);
      const pct = st.duration ? Math.min(100, st.time / st.duration * 100) : 0;
      seekRange.value = pct; seekProg.value = pct;
    }
    bufProg.value = st.buffered || 0;
    const playing = st.playing;
    if (playing !== lastPlayIcon) {
      lastPlayIcon = playing;
      playBtn.querySelector('path').setAttribute('d', playing ? PAUSE_D : PLAY_D);
      playBtn.title = playing ? 'Пауза' : 'Играть';
    }
    playBtn.classList.toggle('vkm-loading', !!st.loading && playing);
    const qlen = st.queue ? st.queue.length : 0;
    playBtn.disabled = !t && !qlen;
    prevBtn.disabled = nextBtn.disabled = qlen < 1;
    seekRange.disabled = dis;
    playerEl.querySelector('.player-track-actions').style.visibility = t ? '' : 'hidden';
    if (type === 'state') {
      const v = st.muted ? 0 : st.volume;
      if (document.activeElement !== volRange) { volRange.value = st.volume; volProg.value = v; }
      volIconUp.style.display = !st.muted && st.volume >= 0.5 ? '' : 'none';
      volIconDown.style.display = !st.muted && st.volume < 0.5 ? '' : 'none';
      volIconOff.style.display = st.muted ? '' : 'none';
      volLabel.classList.toggle('active', st.muted);
      repeatLbl.classList.toggle('active', st.repeat);
      shuffleLbl.classList.toggle('active', st.shuffle);
      renderList(false);
      document.title = t && st.playing ? `${t.artist} — ${t.title}` : (compact ? 'Плеер ВК' : 'Музыка ВКонтакте');
    }
  }
  player.on(render);
  return { playerEl, musicbox };
}
