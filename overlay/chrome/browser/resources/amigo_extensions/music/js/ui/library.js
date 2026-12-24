// «Моя музыка» и плейлисты пользователя + меню действий над треком.
import { api, ensureAuth } from '../vk.js';
import { h, player, showMenu, closeMenu, showMessage, errorText, promptDialog } from './core.js';

const listeners = new Set();
const emit = what => listeners.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } });

export const library = {
  tracks: null,          // массив треков «Моей музыки»
  keys: new Set(),       // ключи треков в «Моей музыке» (и исходные ключи добавленных)
  added: new Map(),      // исходный ключ → {id, owner_id} копии в «Моей музыке»
  deleted: new Map(),    // ключ → трек, удалённый в этой сессии (для «Восстановить»)
  playlists: null,
  loading: null,
  next: null,
  uid: null,

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  async load(force) {
    if (this.loading) return this.loading;
    if (this.tracks && !force) return this.tracks;
    this.loading = (async () => {
      const auth = await ensureAuth();
      this.uid = auth.user_id;
      const first = await api.myTracks(null);
      this.tracks = first.items;
      this.next = first.next;
      this.deleted.clear();
      this.reindex();
      emit('tracks');
      this.loadRest();
      return this.tracks;
    })().finally(() => { this.loading = null; });
    return this.loading;
  },
  async loadMore() {
    if (!this.next || this.loadingMore) return;
    this.loadingMore = true;
    try {
      const r = await api.myTracks(this.next);
      this.tracks.push(...r.items); this.next = r.next; this.reindex(); emit('tracks');
    } finally { this.loadingMore = false; }
  },
  // остальные страницы подгружаются в фоне, чтобы фильтр и «Перемешать» работали по всей коллекции
  async loadRest() {
    const gen = this.gen = (this.gen || 0) + 1;
    while (this.next && gen === this.gen) {
      await new Promise(r => setTimeout(r, 350));
      if (gen !== this.gen) return;
      try { await this.loadMore(); } catch (e) { console.warn('loadRest', e); return; }
    }
  },
  reindex() {
    this.keys = new Set((this.tracks || []).map(t => t.key));
    for (const k of this.added.keys()) this.keys.add(k);
  },
  isMine(t) { return this.keys.has(t.key) && !this.deleted.has(t.key); },
  isDeleted(t) { return this.deleted.has(t.key); },

  async add(t) {
    const r = await api.add(t);
    const copy = { ...t, my_id: r.id, my_owner_id: r.owner_id || this.uid };
    this.added.set(t.key, copy);
    this.deleted.delete(t.key);
    this.keys.add(t.key);
    if (this.tracks && !this.tracks.some(x => x.key === t.key)) this.tracks.unshift(copy);
    else if (this.tracks) this.tracks = this.tracks.map(x => x.key === t.key ? { ...x, ...copy } : x);
    player.send('updateTrack', { key: t.key, patch: { my_id: copy.my_id, my_owner_id: copy.my_owner_id } });
    emit('tracks');
    showMessage(`«${t.title}» добавлен в «Мою музыку»`, 'info');
  },
  async remove(t) {
    const src = this.added.get(t.key) || (this.tracks || []).find(x => x.key === t.key) || t;
    await api.remove(src);
    this.deleted.set(t.key, src);
    emit('tracks');
    showMessage(`«${t.title}» удалён из «Моей музыки»`, 'info');
  },
  async restore(t) {
    const src = this.deleted.get(t.key) || t;
    await api.restore(src);
    this.deleted.delete(t.key);
    emit('tracks');
  },

  async loadPlaylists(force) {
    if (this.playlists && !force) return this.playlists;
    if (!this.plLoading) this.plLoading = api.playlists().then(p => { this.playlists = p; emit('playlists'); return p; }).finally(() => { this.plLoading = null; });
    return this.plLoading;
  },
  async createPlaylist(title) {
    const pl = await api.createPlaylist(title);
    (this.playlists || (this.playlists = [])).unshift(pl);
    emit('playlists');
    return pl;
  },
  async addToPlaylist(pl, t) {
    await api.addToPlaylist(pl, t);
    pl.count = (pl.count || 0) + 1;
    emit('playlist:' + pl.key);
    showMessage(`«${t.title}» добавлен в плейлист «${pl.title}»`, 'info');
  },
  changed(what) { emit(what); }
};

const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); showMessage(errorText(e)); } };

// Меню «+» у трека
export async function trackMenu(anchor, track, extra = []) {
  const items = [
    { title: 'Играть следующим', onClick: () => player.send('enqueue', { tracks: [track], next: true }) },
    { title: 'Добавить в очередь', onClick: () => player.send('enqueue', { tracks: [track] }) },
    '-'
  ];
  if (library.isMine(track)) items.push({ title: 'Удалить из «Моей музыки»', onClick: guard(() => library.remove(track)) });
  else if (library.isDeleted(track)) items.push({ title: 'Восстановить в «Моей музыке»', onClick: guard(() => library.restore(track)) });
  else items.push({ title: 'Добавить в «Мою музыку»', onClick: guard(() => library.add(track)) });
  items.push(...extra);
  items.push({ title: 'Найти другие треки исполнителя', onClick: () => { location.hash = '#search/' + encodeURIComponent(track.artist); } });
  items.push('-', { header: 'Добавить в плейлист' });
  const plBox = h('div.track-actions-submenu', null, h('p.add-to-playlist-title', { text: 'Загрузка…' }));
  items.push({ element: plBox });
  const input = h('input.form-control', { type: 'text', placeholder: 'Новый плейлист', maxlength: 128 });
  const create = guard(async () => {
    const title = input.value.trim();
    if (!title) { input.focus(); return; }
    const pl = await library.createPlaylist(title);
    await library.addToPlaylist(pl, track);
    closeMenu();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
  items.push({ element: h('div.new-playlist', null, input, h('button.btn.btn-xs.btn-general', { type: 'button', text: 'Создать', onclick: create })) });
  const pop = showMenu(anchor, items);
  try {
    const pls = (await library.loadPlaylists()).filter(p => p.mine);
    plBox.textContent = '';
    if (!pls.length) plBox.append(h('p.add-to-playlist-title', { text: 'У вас пока нет плейлистов' }));
    const ul = h('ul.add-to-playlist-container');
    for (const pl of pls) ul.append(h('li', { text: pl.title, onclick: guard(async e => { e.stopPropagation(); closeMenu(); await library.addToPlaylist(pl, track); }) }));
    plBox.append(ul);
  } catch (e) {
    plBox.textContent = '';
    plBox.append(h('p.add-to-playlist-title', { text: 'Не удалось загрузить плейлисты' }));
  }
  return pop;
}

export async function renamePlaylistFlow(pl) {
  const title = await promptDialog('Название плейлиста', pl.title);
  if (!title || title === pl.title) return false;
  await api.renamePlaylist(pl, title);
  pl.title = title;
  library.changed('playlists');
  return true;
}
