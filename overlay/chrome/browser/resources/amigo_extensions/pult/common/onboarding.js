// Экран знакомства — один раз после установки.
// Встроенное расширение запускается раньше первого окна браузера, поэтому ждём его.
async function open() {
  const url = chrome.runtime.getURL('onboarding/index.html');
  for (let i = 0; i < 50; i++) {
    const windows = await chrome.windows.getAll({ windowTypes: ['normal'] }).catch(() => []);
    if (windows.length && await chrome.tabs.create({ url, windowId: windows[0].id }).catch(() => null)) return;
    await new Promise(r => setTimeout(r, 300));
  }
}
chrome.runtime.onInstalled.addListener(d => {
  if (d.reason === 'install') open();
  // боковая панель теперь отдельное расширение: её старые токены здесь больше не нужны
  chrome.storage.local.remove(['social_auth_ok', 'social_auth_mm', 'social_auth_tw']);
});
