// Связь между расширениями «Пульт», «Амиго — музыка ВКонтакте» и «Амиго — боковая панель».
// Каждое работает и само по себе. ID музыки и панели постоянные (заданы ключом в их manifest.json),
// у Пульта ID зависит от папки, поэтому обращения всегда идут от него, а не к нему.
export const MUSIC_ID = 'okgfamkkbpljcdlhmgfikfgkcdlbbnii';
export const SIDEBAR_ID = 'hcfpllnhinakhjpllmhelgfjebojlkjj';

// Ответ другого расширения или null, если оно не установлено либо выключено
export const ask = (id, msg) => chrome.runtime.sendMessage(id, msg).then(r => r || null, () => null);

// Общая часть приёма: проверка связи и тема. handlers — свои команды расширения.
export function listen(handlers = {}) {
  chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
    if (!msg || typeof msg.cmd !== 'string') return false;
    const own = Object.hasOwn(handlers, msg.cmd) ? handlers[msg.cmd] : null;
    const run = msg.cmd === 'ping' ? async () => ({ ok: true, version: chrome.runtime.getManifest().version })
      : msg.cmd === 'theme' ? () => takeTheme(msg) : own && (() => own(msg, sender));
    if (!run) return false;
    Promise.resolve().then(run).then(r => reply(r || { ok: true }), e => reply({ error: e.message }));
    return true;
  });
}
// initial — тема при знакомстве: не меняет ту, что уже выбрана здесь вручную
async function takeTheme({ mode, initial }) {
  if (!['auto', 'light', 'dark'].includes(mode)) throw new Error('неизвестная тема');
  if (initial && (await chrome.storage.local.get('ui_theme')).ui_theme) return;
  await chrome.storage.local.set({ ui_theme: mode });
}
