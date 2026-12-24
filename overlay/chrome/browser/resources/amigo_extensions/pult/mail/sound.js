// Невидимый документ: один раз проигрывает звук и просит фоновую часть закрыть себя.
var a = document.getElementById('a'), done = function() { chrome.runtime.sendMessage({ target: 'mail', q: 'sound-end' }).catch(function() {}); };
a.addEventListener('ended', done); a.addEventListener('error', done);
a.play().catch(done);
