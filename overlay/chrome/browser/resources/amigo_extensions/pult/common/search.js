// Поисковая система Пульта — та же, что в адресной строке браузера.
(function() {
    'use strict';
    var MARK = 'AMIGOQUERY';
    var GOOGLE = { name: 'Google', keyword: 'google.com', isDefault: true, searchUrl: 'https://www.google.com/search?q=' + MARK,
        suggestUrl: 'https://www.google.com/complete/search?client=chrome&ie=utf-8&oe=utf-8&q=' + MARK };
    var api = chrome.amigoPrivate, engines = [GOOGLE], listeners = [];
    function current() { return engines.find(function(e) { return e.isDefault; }) || engines[0]; }
    function fill(url, query) { return url && url.split(MARK).join(encodeURIComponent(query)); }
    function load() {
        if (!api) return Promise.resolve();
        return api.getSearchEngines().then(function(list) {
            if (!list.length) return;
            engines = list; listeners.forEach(function(f) { f(); });
        }).catch(function() { });
    }
    window.AmigoSearch = {
        engines: function() { return engines; },
        current: current,
        searchUrl: function(query) { return fill(current().searchUrl, query); },
        suggestUrl: function(query) { return fill(current().suggestUrl, query); },
        select: function(keyword) { return api ? api.setSearchEngine(keyword).catch(function() { }).then(load) : Promise.resolve(); },
        onChange: function(f) { listeners.push(f); }
    };
    load();
    // Поисковую систему могли сменить в настройках браузера
    addEventListener('focus', load);
})();
