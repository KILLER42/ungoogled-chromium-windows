// Stand-in for the Amigo browser's "master plugin" (chrome-extension://eeecheimdlkopnpajfcdmacgkjlkcmji/resources/amigo.js).
// The original sent usage statistics; here every metric call is a no-op and nothing leaves the browser.
(function () {
    'use strict';
    function noop() { return null; }
    function metricStub() {
        return new Proxy({ }, {
            get: function (target, key) {
                if (key in target) { return target[key]; }
                // not a promise and not an ES module namespace, just an object with no-op methods
                if (typeof key === 'symbol' || key === 'then' || key === 'default' || key === 'toJSON' || String(key).indexOf('__') === 0) { return undefined; }
                return noop;
            },
            set: function (target, key, value) { target[key] = value; return true; }
        });
    }
    window.Amigo = {
        Metric: { create: function () { return metricStub(); } },
        Connect: { create: noop, on: noop }
    };
})();
