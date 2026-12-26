// Кнопка «Добавить в Amigo» на страницах расширений в магазинах
// Chrome Web Store, Opera addons и Mozilla Add-ons.
'use strict';

(() => {
  const RU = (navigator.language || '').toLowerCase().startsWith('ru');
  const TEXT = RU ? 'Добавить в Amigo' : 'Add to Amigo';
  const VERSION = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || '159.0.0.0';

  function chromeUrl(id) {
    return 'https://clients2.google.com/service/update2/crx?response=redirect' +
        '&os=win&arch=x64&os_arch=x86_64&nacl_arch=x86-64&prod=chromiumcrx' +
        '&prodchannel=unknown&prodversion=' + VERSION +
        '&acceptformat=crx2,crx3&x=' +
        encodeURIComponent('id=' + id + '&installsource=ondemand&uc');
  }

  // «Установить Chrome», «Скачать Chrome», «Install Chrome».
  const AD = /(install|download|get|switch to|установить|скачать|загрузить|перейти на|завантажити|встановити)\s+(google\s+)?chrome/i;

  // Каждый магазин: адрес файла расширения и кнопка сайта, которую мы заменяем.
  const STORES = {
    'chromewebstore.google.com': {
      file() {
        const m = location.pathname.match(/\/detail\/(?:[^/]+\/)?([a-p]{32})(?:\/|$)/);
        return m && chromeUrl(m[1]);
      },
      button() {
        // Сначала кнопка рядом с названием расширения, потом в верхней части
        // страницы: заголовков h1 бывает несколько (например, у баннера).
        const isInstall = b => b !== ours && !b.closest('header, nav, footer') &&
            /^\s*(add to|get\b|install|remove|установить|добавить|удалить|получить|встановити|додати|видалити|отримати)/i
                .test(b.textContent) && !AD.test(b.textContent);
        for (const h1 of document.querySelectorAll('h1')) {
          const area = h1.closest('section') || h1.parentElement;
          const found = [...area.querySelectorAll('button')].find(isInstall);
          if (found) return found;
        }
        return [...document.querySelectorAll('main button')].find(isInstall) || null;
      },
      // Баннер «Перейдите на Chrome, чтобы устанавливать расширения».
      cleanUp() {
        for (const link of document.querySelectorAll('a[href*="google.com/chrome"], button')) {
          if (link.closest('footer') || !AD.test(link.textContent)) continue;
          let banner = link;
          for (let e = link; e && e !== document.body; e = e.parentElement) {
            if (e.matches('main, header') || e.querySelector('h1, main, header, form') ||
                e.getBoundingClientRect().height > 200) break;
            banner = e;
          }
          banner.style.setProperty('display', 'none', 'important');
        }
      },
    },
    'addons.opera.com': {
      file() {
        const m = location.pathname.match(/\/extensions\/details\/([^/]+)/);
        return m && location.origin + '/extensions/download/' + m[1] + '/';
      },
      button() {
        return document.querySelector(
            'a[href*="/extensions/download/"], .btn-install, ' +
            'a.get-opera-btn:not(.overlay)');
      },
    },
    'addons.mozilla.org': {
      file() {
        if (!/\/addon\/[^/]+/.test(location.pathname)) return null;
        const a = document.querySelector(
            '.InstallButtonWrapper a[href*="/downloads/file/"], ' +
            'a[href*="/firefox/downloads/file/"], a[href$=".xpi"]');
        if (a) return a.href;
        const slug = location.pathname.match(/\/addon\/([^/]+)/)[1];
        return location.origin + '/firefox/downloads/latest/' + slug + '/';
      },
      button() {
        return document.querySelector(
            '.InstallButtonWrapper .GetFirefoxButton-button, ' +
            '.InstallButtonWrapper .GetFirefoxButton, ' +
            '.InstallButtonWrapper .AMInstallButton');
      },
    },
  };
  STORES['chrome.google.com'] = STORES['chromewebstore.google.com'];

  const store = STORES[location.hostname];
  if (!store) return;

  let ours = null;
  let hidden = null;
  let rejected = null;

  function create() {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.amigoInstall = '';
    b.textContent = TEXT;
    b.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const url = store.file();
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.style.display = 'none';
      document.body.append(a);
      a.click();
      a.remove();
    }, true);
    return b;
  }

  const BASE = 'all:initial;box-sizing:border-box;display:inline-block;' +
      'background:#43b200;color:#fff;font:bold 14px/20px "Open Sans","Segoe UI",sans-serif;' +
      'padding:10px 24px;cursor:pointer;text-align:center;white-space:nowrap;';
  const FLOAT = 'position:fixed;z-index:2147483647;right:24px;bottom:24px;' +
      'box-shadow:0 2px 12px rgba(0,0,0,.35);';

  // Кнопка на странице есть, но её может быть не видно: сайт спрятал место.
  function isVisible(e) {
    const box = e.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && e.checkVisibility({visibilityProperty: true, opacityProperty: true});
  }

  function float() {
    if (hidden) hidden.style.removeProperty('display');
    hidden = null;
    ours.style.cssText = BASE + FLOAT;
    document.body.append(ours);
  }

  function update() {
    store.cleanUp?.();
    if (!store.file()) {
      ours?.remove();
      if (hidden) hidden.style.removeProperty('display');
      ours = hidden = null;
      return;
    }
    const theirs = store.button();
    const inPlace = theirs && theirs !== ours;
    if (ours?.isConnected && ours.style.position === 'fixed' && isVisible(ours) &&
        (!inPlace || theirs === rejected)) {
      return;
    }
    if (ours?.isConnected && isVisible(ours) &&
        (hidden ? hidden.isConnected && hidden === theirs
                : !inPlace)) {
      return;
    }
    if (hidden) hidden.style.removeProperty('display');
    hidden = null;
    ours ??= create();
    if (inPlace && theirs !== rejected) {
      hidden = theirs;
      ours.style.cssText = BASE;
      theirs.before(ours);
      theirs.style.setProperty('display', 'none', 'important');
      if (isVisible(ours)) return;
    }
    // Вёрстка сайта изменилась: показываем кнопку в углу страницы.
    rejected = inPlace ? theirs : null;
    float();
  }

  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; update(); }, 200);
  }).observe(document.documentElement, {childList: true, subtree: true});
  update();
})();
