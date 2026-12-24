// Замена «служб» экрана приветствия Амиго: вместо chrome.amigo / chrome.taskbar / chrome.import,
// статистики и загрузки сценария с data.amigo.mail.ru — только действия внутри Chromium.
(function() {
    'use strict';
    var timer;
    function toast(text) {
        var el = document.getElementById('toast');
        el.textContent = text; el.classList.add('show');
        clearTimeout(timer); timer = setTimeout(function() { el.classList.remove('show'); }, 7000);
    }
    window.OnboardingServices = {
        screens: ['mail', 'music', 'vk', 'ok', 'mm', 'minigames', 'thankyou'],
        createShortcut: function(key) {
            return window.DirectShortcuts.save(key).then(function() {
                var name = window.DirectShortcuts.list[key].title;
                toast('Архив с ярлыком «' + name + '» сохранён в загрузки. Откройте его и перенесите ярлык на рабочий стол.');
            }, function(e) { toast('Не удалось сохранить ярлык: ' + e.message); });
        },
        importData: function(asked) { if (asked) chrome.tabs.create({ url: 'chrome://settings/importData', active: false }); },
        makeDefault: function() { chrome.tabs.create({ url: 'chrome://settings/defaultBrowser' }); },
        finish: function() { chrome.storage.local.set({ onboarding_done: true }); setTimeout(function() { chrome.tabs.update({ url: 'chrome://newtab/' }); }, 300); }
    };
})();
