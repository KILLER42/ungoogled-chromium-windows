// Фоновая часть связи: тема Пульта передаётся музыке и боковой панели, данные прежнего
// встроенного плеера один раз переносятся в расширение с музыкой.
import { ask, MUSIC_ID, SIDEBAR_ID } from './friends.js';
const PLAYER = ['player_state', 'player_queue', 'search_history'], ALSO = ['settings', 'vk_domain', 'logged_out'];

chrome.storage.onChanged.addListener((c, area) => {
  if (area !== 'local' || !c.ui_theme || !c.ui_theme.newValue) return;
  for (const id of [MUSIC_ID, SIDEBAR_ID]) ask(id, { cmd: 'theme', mode: c.ui_theme.newValue });
});
(async () => {
  const r = await chrome.storage.local.get([...PLAYER, ...ALSO, 'ui_theme', 'friends_met']), met = r.friends_met || {};
  for (const id of [MUSIC_ID, SIDEBAR_ID]) if (r.ui_theme && !met[id]) { const a = await ask(id, { cmd: 'theme', mode: r.ui_theme, initial: true }); if (a && a.ok) met[id] = true; }
  if (JSON.stringify(met) !== JSON.stringify((await chrome.storage.local.get('friends_met')).friends_met || {})) await chrome.storage.local.set({ friends_met: met });
  if (!PLAYER.some(k => r[k])) return;
  const a = await ask(MUSIC_ID, { cmd: 'import', data: Object.fromEntries([...PLAYER, ...ALSO].filter(k => r[k] !== undefined).map(k => [k, r[k]])) });
  if (a && a.ok) await chrome.storage.local.remove([...PLAYER, 'vk_domain', 'logged_out']);
})().catch(e => console.warn('friends', e.message));
