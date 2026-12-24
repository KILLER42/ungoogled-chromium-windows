// Список треков в стиле Амиго.Музыки и плитки плейлистов.
import { h, icon, player, fmtTime, setBg, showMessage, errorText } from './core.js';
import { library, trackMenu } from './library.js';

let curKey = null, curPlaying = false;
function refreshHighlight() {
  document.querySelectorAll('.track-list-item[data-key]').forEach(li => {
    const on = li.dataset.key === curKey;
    li.classList.toggle('selected', on);
    li.classList.toggle('played', on && curPlaying);
  });
}
player.on((type, st) => {
  if (!st) return;
  const k = st.current ? st.current.key : null;
  if (k !== curKey || st.playing !== curPlaying) { curKey = k; curPlaying = st.playing; refreshHighlight(); }
});
library.on(what => { if (what === 'tracks') document.querySelectorAll('.track-list-item[data-key]').forEach(li => li._refresh && li._refresh()); });

// opts: { myMusic, source, removable(track)->bool, onRemove(track), removeTitle, menuExtra(track)->items, emptyText, columns }
export function trackList(tracks, opts = {}) {
  const ol = h('ol.track-list');
  tracks.forEach((t, i) => ol.append(trackRow(tracks, t, i, opts)));
  const wrap = h('div.track-list-groups', null, h('div.track-list-group', null, ol, h('hr.track-list-group-divider')));
  if (!tracks.length) return h('div.track-list-empty-text', null, h('p', { text: opts.emptyText || 'Список треков пуст.' }));
  setTimeout(refreshHighlight);
  return h('div' + (opts.columns === 1 ? '' : '.multicolumn'), null, wrap);
}

function trackRow(list, t, i, opts) {
  const name = h('div.track-list-item-name', { title: `${t.artist} — ${t.title}` }, h('span.vkm-artist', { text: t.artist }), ' — ', t.title);
  const actions = h('div.track-list-item-actions');
  const li = h('li.track-list-item', { 'data-key': t.key },
    h('div.track-list-item-play', null, icon('play'), ' ', icon('pause'), ' ', icon('ban-circle')),
    name, actions, h('div.track-list-item-duration', { text: fmtTime(t.duration) }));
  li._refresh = () => {
    actions.textContent = '';
    const deleted = opts.myMusic && library.isDeleted(t);
    li.classList.toggle('vkm-deleted', !!deleted);
    li.classList.toggle('disconnected', !!t.restricted);
    if (deleted) {
      actions.append(h('div.track-list-item-action.vkm-restore', { title: 'Восстановить', onclick: async e => {
        e.stopPropagation();
        try { await library.restore(t); } catch (err) { showMessage(errorText(err)); }
      } }, icon('repeat'), ' Восстановить'));
      return;
    }
    actions.append(h('div.track-list-item-action.track-list-item-action-add.glyphicon.glyphicon-plus', {
      title: 'Добавить в «Мою музыку», плейлист или очередь',
      onclick: e => { e.stopPropagation(); trackMenu(e.currentTarget, t, opts.menuExtra ? opts.menuExtra(t) : []); }
    }));
    if (opts.removable && opts.removable(t)) {
      actions.append(h('div.track-list-item-action.track-list-item-action-remove.glyphicon.glyphicon-trash', {
        title: opts.removeTitle || 'Удалить',
        onclick: async e => {
          e.stopPropagation();
          try { await opts.onRemove(t); li._refresh(); } catch (err) { showMessage(errorText(err)); }
        }
      }));
    } else if (!library.isMine(t) && library.tracks) {
      actions.append(h('div.track-list-item-action.glyphicon.glyphicon-heart-empty.vkm-quick-add', {
        title: 'Добавить в «Мою музыку»',
        onclick: async e => {
          e.stopPropagation();
          try { await library.add(t); li._refresh(); } catch (err) { showMessage(errorText(err)); }
        }
      }));
    }
  };
  li._refresh();
  li.addEventListener('click', () => {
    if (li.classList.contains('vkm-deleted')) return;
    if (curKey === t.key) { player.send('toggle'); return; }
    const src = opts.currentList ? opts.currentList() : list;
    const playable = src.filter(x => !x.restricted && !(opts.myMusic && library.isDeleted(x)));
    const idx = playable.indexOf(t);
    if (idx < 0) { showMessage('Этот трек недоступен для прослушивания'); return; }
    player.send('playList', { tracks: playable, index: idx, source: opts.source || '' });
  });
  return li;
}

// Плитки плейлистов. opts: { onOpen(pl), tools(pl) -> [elements] }
export function playlistTiles(items, opts = {}) {
  const box = h('div.tile-container.playlists.vkm-tiles');
  for (const pl of items) {
    const cover = h('div.tile__cover');
    if (pl.cover) setBg(cover, pl.cover);
    const tile = h('div.tile', { title: pl.title, onclick: () => opts.onOpen && opts.onOpen(pl) },
      opts.tools ? h('div.pull-right.tile__tools.vkm-tools', null, opts.tools(pl)) : null,
      cover,
      h('div.tile__title', { text: pl.title }),
      h('div.vkm-tile-sub', { text: pl.subtitle || (pl.count ? pl.count + ' ' + (pl.count % 10 === 1 && pl.count % 100 !== 11 ? 'трек' : 'треков') : '') }));
    box.append(tile);
  }
  return box;
}
