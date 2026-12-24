// Ярлыки на сайты: прямые адреса, без r.mail.ru и 1l-go.mail.ru.
// Обычный скрипт (не модуль): используется и страницей знакомства, и настройками.
// Ярлык со значком создаёт на рабочем столе сам браузер (chrome.amigoPrivate).
// Адреса и значки ярлыков заданы в amigo_private_api.cc, здесь — те же адреса для показа.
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
    function create(key) { return chrome.amigoPrivate.createShortcut(key); }
    async function createAll() { for (var key of Object.keys(LIST)) await create(key); }
    window.DirectShortcuts = { list: LIST, create: create, createAll: createAll };
})();
