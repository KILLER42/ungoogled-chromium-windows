// Тема оформления (общая для всех страниц расширения).
// Режим хранится в chrome.storage.local ('ui_theme': auto | light | dark) и копируется в localStorage,
// чтобы страница сразу открывалась в нужной теме, без мигания.
// «auto» берёт тему браузера/системы (prefers-color-scheme).
(function() {
    'use strict';
    var KEY = 'ui_theme';
    var root = document.documentElement;
    var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    var mode = 'auto';
    try { mode = localStorage.getItem(KEY) || 'auto'; } catch (e) { }

    function isDark() {
        return mode === 'dark' || (mode !== 'light' && !!(mq && mq.matches));
    }
    function apply() {
        var dark = isDark();
        root.setAttribute('data-theme', dark ? 'dark' : 'light');
        root.style.colorScheme = dark ? 'dark' : 'light';
        try { window.dispatchEvent(new CustomEvent('ui-theme-changed', { detail: { mode: mode, dark: dark } })); } catch (e) { }
    }
    function setMode(next, store) {
        mode = next === 'light' || next === 'dark' ? next : 'auto';
        try { localStorage.setItem(KEY, mode); } catch (e) { }
        apply();
        if (store && window.chrome && chrome.storage) {
            var data = {}; data[KEY] = mode;
            chrome.storage.local.set(data);
        }
    }
    apply();
    if (mq) {
        if (mq.addEventListener) { mq.addEventListener('change', apply); } else if (mq.addListener) { mq.addListener(apply); }
    }
    // фоновая вкладка может не получить событие смены темы системы — проверяем при возврате
    document.addEventListener('visibilitychange', function() { if (!document.hidden) { apply(); } });
    if (window.chrome && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(KEY, function(r) {
            var stored = r && r[KEY];
            if (stored && stored !== mode) { setMode(stored, false); }
        });
        chrome.storage.onChanged.addListener(function(changes, area) {
            if (area === 'local' && changes[KEY]) { setMode(changes[KEY].newValue, false); }
        });
    }
    window.uiTheme = {
        get: function() { return mode; },
        isDark: isDark,
        set: function(next) { setMode(next, true); }
    };
})();
