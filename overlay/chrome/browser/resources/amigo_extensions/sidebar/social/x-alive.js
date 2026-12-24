// Выполняется на x.com. Если страница открыта внутри боковой панели, сообщает ей, что показалась; в обычных вкладках молчит.
if (location.ancestorOrigins[0] === 'chrome-extension://' + chrome.runtime.id) chrome.runtime.sendMessage({ target: 'x-pane', q: 'alive' }).catch(() => {});
