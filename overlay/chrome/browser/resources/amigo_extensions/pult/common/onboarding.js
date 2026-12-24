// Экран знакомства — один раз после установки.
chrome.runtime.onInstalled.addListener(d => {
  if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/index.html') });
  // боковая панель теперь отдельное расширение: её старые токены здесь больше не нужны
  chrome.storage.local.remove(['social_auth_ok', 'social_auth_mm', 'social_auth_tw']);
});
