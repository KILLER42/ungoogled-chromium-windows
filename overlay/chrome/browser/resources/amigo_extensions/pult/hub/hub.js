// Общее меню кнопки на панели: сайт в Пульт, быстрые ссылки, менеджер вкладок и почта.
import { ask, MUSIC_ID } from '../common/friends.js';
(function() {
    'use strict';
    const $ = s => document.querySelector(s);
    const SECTIONS = {
        tabs: { url: '../tabs/popup.html', height: 393 },
        mail: { url: '../mail/popup.html', height: 393 }
    };
    const isWebPage = url => /^https?:\/\//i.test(url || '');
    let tab = null;

    // ---------- сайт в Пульт ----------
    // Движок Пульта (300 КБ) грузится после показа меню: ссылки и разделы доступны сразу
    let backendLoad = null;
    function loadBackend() {
        if (!backendLoad) backendLoad = new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = '../js/background.js';
            sc.onload = () => resolve(window.__ntpBackend);
            sc.onerror = () => reject(new Error('backend'));
            document.body.append(sc);
        });
        return backendLoad;
    }
    function call(request) {
        return loadBackend().then(backend => backend.ready.then(() => new Promise(resolve => {
            const handled = backend.handler(request, { id: 'hub' }, resolve);
            if (handled === false) resolve(null);
        })));
    }
    async function refreshSite() {
        const btn = $('.hub-pult');
        if (!tab || !isWebPage(tab.url)) {
            $('.hub-host').textContent = 'Эту страницу нельзя добавить в Пульт';
            $('.hub-favicon').hidden = true;
            btn.hidden = true;
            return;
        }
        const host = new URL(tab.url).hostname.replace(/^www\./, '');
        $('.hub-host').textContent = host;
        $('.hub-host').title = tab.title || host;
        $('.hub-favicon').src = chrome.runtime.getURL('/_favicon/?size=32&pageUrl=' + encodeURIComponent(tab.url));
        const info = await call({ type: 'check_site', url: tab.url });
        btn.hidden = false;
        btn.disabled = !info || (!info.isAdded && !info.canAdd);
        btn.classList.toggle('added', !!(info && info.isAdded));
        btn.textContent = !info ? '…' : info.isAdded ? '✓ В Пульте' : info.canAdd ? '+ В Пульт' : 'Нет места';
        btn.title = info && info.isAdded ? 'Сайт уже в Пульте — нажмите, чтобы убрать' : 'Добавить сайт плиткой в Пульт';
    }
    $('.hub-pult').addEventListener('click', async () => {
        const btn = $('.hub-pult');
        btn.disabled = true;
        const info = await call({ type: 'check_site', url: tab.url });
        if (info && info.isAdded) {
            await call({ type: 'remove_site', url: tab.url });
        } else if (info && info.canAdd) {
            await call({ type: 'add_site', url: tab.url, source: { url: tab.url, title: tab.title || '' } });
        }
        await refreshSite();
    });

    // ---------- страницы расширения ----------
    document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', async () => {
        const url = chrome.runtime.getURL(b.dataset.open);
        const [existing] = await chrome.tabs.query({ url: url.split('#')[0] + '*' });
        if (existing) {
            await chrome.tabs.update(existing.id, url.includes('#') ? { active: true, url } : { active: true });
            await chrome.windows.update(existing.windowId, { focused: true });
        } else {
            await chrome.tabs.create({ url });
        }
        window.close();
    }));

    // ---------- музыка: отдельное расширение, кнопка есть, только если оно установлено ----------
    const music = $('.hub-music');
    ask(MUSIC_ID, { cmd: 'ping' }).then(r => { music.hidden = !(r && r.ok); });
    music.addEventListener('click', async () => { await ask(MUSIC_ID, { cmd: 'open' }); window.close(); });

    // ---------- счётчик почты на вкладке раздела ----------
    const paintMail = st => { const n = st ? st.accounts.reduce((s, a) => s + a.count, 0) : 0; $('.hub-count').textContent = n || ''; };
    chrome.storage.session.get('mail_state').then(r => paintMail(r.mail_state));
    chrome.storage.session.onChanged.addListener(c => { if (c.mail_state) paintMail(c.mail_state.newValue); });

    // ---------- разделы ----------
    function show(name) {
        const sec = SECTIONS[name] || SECTIONS.tabs;
        name = SECTIONS[name] ? name : 'tabs';
        document.querySelectorAll('[data-section]').forEach(b => {
            b.classList.toggle('active', b.dataset.section === name);
            b.setAttribute('aria-selected', b.dataset.section === name);
        });
        const frame = $('.hub-frame');
        frame.style.height = sec.height + 'px';
        frame.src = sec.url;
        document.body.dataset.section = name;
        try { localStorage.setItem('hub_section', name); } catch (e) { }
    }
    document.querySelectorAll('[data-section]').forEach(b => b.addEventListener('click', () => show(b.dataset.section)));

    let start = 'tabs';
    try { start = localStorage.getItem('hub_section') || 'tabs'; } catch (e) { }
    // Браузер открывает меню с нужным разделом: hub.html#tabs
    const asked = location.hash.slice(1);
    show(SECTIONS[asked] ? asked : start);

    const forced = /#tab=(\d+)/.exec(location.hash); // для проверки: меню для заданной вкладки
    const pick = forced ? chrome.tabs.get(+forced[1]).then(t => [t]) : chrome.tabs.query({ active: true, currentWindow: true });
    pick.then(tabs => {
        tab = tabs[0] || null;
        refreshSite().then(async () => {
            // Пункт «Добавить на Пульт» под адресной строкой: hub.html#add
            const btn = $('.hub-pult');
            if (location.hash === '#add' && !btn.hidden && !btn.disabled && !btn.classList.contains('added')) btn.click();
        }).catch(() => { $('.hub-pult').hidden = true; });
    });
})();
