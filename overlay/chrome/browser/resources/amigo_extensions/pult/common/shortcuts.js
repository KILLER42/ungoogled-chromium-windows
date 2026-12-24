// Ярлыки на сайты: прямые адреса, без r.mail.ru и 1l-go.mail.ru.
// Обычный скрипт (не модуль): используется и страницей знакомства, и настройками.
// Chromium не даёт расширениям сохранять файлы .url («Invalid filename»), поэтому ярлык кладётся в ZIP.
(function() {
    'use strict';
    var LIST = {
        vk: { title: 'ВКонтакте', url: 'https://vk.com/' },
        ok: { title: 'Одноклассники', url: 'https://ok.ru/' },
        mm: { title: 'Мой Мир', url: 'https://my.mail.ru/' },
        mail: { title: 'Почта Mail.ru', url: 'https://e.mail.ru/inbox/' },
        music: { title: 'Музыка ВКонтакте', url: 'https://vk.com/audio' },
        minigames: { title: 'Игры Mail.ru', url: 'https://games.mail.ru/' }
    };
    function crc32(b) {
        var c = -1;
        for (var i = 0; i < b.length; i++) { c ^= b[i]; for (var k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); }
        return (c ^ -1) >>> 0;
    }
    // ZIP из одного файла без сжатия, имя в UTF-8
    function zip(name, text) {
        var enc = new TextEncoder(), n = enc.encode(name), d = enc.encode(text), crc = crc32(d), t = new Date();
        var time = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, date = t.getFullYear() - 1980 << 9 | t.getMonth() + 1 << 5 | t.getDate();
        function pack(fields) { var out = []; fields.forEach(function(f) { for (var i = 0; i < f[1]; i++) out.push(Math.floor(f[0] / Math.pow(256, i)) & 255); }); return out; }
        var common = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [crc, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
        var local = pack([[0x04034b50, 4]].concat(common)), central = pack([[0x02014b50, 4], [20, 2]].concat(common, [[0, 2], [0, 2], [0, 2], [0, 4], [0, 4]]));
        var end = pack([[0x06054b50, 4], [0, 2], [0, 2], [1, 2], [1, 2], [central.length + n.length, 4], [local.length + n.length + d.length, 4], [0, 2]]);
        return new Uint8Array([].concat(local, Array.from(n), Array.from(d), central, Array.from(n), end));
    }
    async function download(url, filename) {
        var id = await chrome.downloads.download({ url: url, filename: filename, conflictAction: 'uniquify', saveAs: false });
        for (var i = 0; i < 40; i++) {
            var d = (await chrome.downloads.search({ id: id }))[0];
            if (d && d.state !== 'in_progress') { if (d.state === 'interrupted') throw new Error(d.error || 'загрузка прервана'); return { id: id, file: d.filename }; }
            await new Promise(function(r) { setTimeout(r, 150); });
        }
        return { id: id, file: filename };
    }
    async function save(key) {
        var s = LIST[key], url = URL.createObjectURL(new Blob([zip(s.title + '.url', '[InternetShortcut]\r\nURL=' + s.url + '\r\n')], { type: 'application/zip' }));
        try { return await download(url, 'yarlyk-' + key + '.zip'); } finally { URL.revokeObjectURL(url); }
    }
    function savePack() { return download(chrome.runtime.getURL('shortcuts/pult-shortcuts.zip'), 'pult-shortcuts.zip'); }
    window.DirectShortcuts = { list: LIST, save: save, savePack: savePack };
})();
