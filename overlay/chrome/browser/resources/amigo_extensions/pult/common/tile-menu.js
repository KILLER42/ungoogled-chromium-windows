// Меню по правой кнопке мыши в Пульте: у плитки и на пустом месте.
(function() {
    'use strict';

    let menu = null;
    let dialog = null;
    let returnFocus = null;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function closeMenu() {
        if (!menu) return;
        menu.remove();
        menu = null;
        if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
        returnFocus = null;
    }

    function move(step) {
        const items = [...menu.querySelectorAll('button:not(:disabled)')];
        if (!items.length) return;
        const now = items.indexOf(document.activeElement);
        const next = step === 'first' ? 0 : step === 'last' ? items.length - 1
            : now < 0 ? (step > 0 ? 0 : items.length - 1) : (now + step + items.length) % items.length;
        items[next].focus();
    }

    function showMenu(x, y, items) {
        closeMenu();
        returnFocus = document.activeElement === document.body ? null : document.activeElement;
        menu = element('div', 'pult-menu');
        menu.setAttribute('role', 'menu');
        menu.tabIndex = -1;
        for (const item of items) {
            const button = element('button', 'pult-menu-item', item.title);
            button.type = 'button';
            button.setAttribute('role', 'menuitem');
            button.disabled = !item.run;
            button.addEventListener('mouseenter', () => button.focus({ preventScroll: true }));
            button.addEventListener('click', event => { event.stopPropagation(); closeMenu(); item.run(); });
            menu.append(button);
        }
        menu.addEventListener('mouseleave', () => menu && menu.focus({ preventScroll: true }));
        document.body.append(menu);
        // меню целиком помещается в окно
        const box = menu.getBoundingClientRect();
        const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
        menu.style.left = Math.max(0, x + box.width > width ? x - box.width : x) + 'px';
        menu.style.top = Math.max(0, y + box.height > height ? y - box.height : y) + 'px';
        menu.focus({ preventScroll: true });
    }

    function parseUrl(text) {
        text = text.trim();
        if (!text) return null;
        try {
            const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
            const url = new URL(full ? text : 'https://' + text);
            if (url.protocol === 'file:') return url.href;
            const isHost = /^[^%\s]+$/.test(url.hostname) && (full || /\.|^localhost$|^\[/.test(url.hostname));
            return /^(https?|ftp):$/.test(url.protocol) && isHost ? url.href : null;
        } catch (e) {
            return null;
        }
    }

    function closeDialog() {
        if (dialog) dialog.remove();
        dialog = null;
    }

    function showEditor(title, address, save) {
        closeDialog();
        dialog = element('div', 'pult-edit-overlay');
        const form = element('form', 'pult-edit');
        form.setAttribute('role', 'dialog');
        form.setAttribute('aria-modal', 'true');
        const field = (caption, value) => {
            const label = element('label', 'pult-edit-field', caption);
            const input = element('input', 'pult-edit-input');
            input.type = 'text';
            input.value = value;
            input.spellcheck = false;
            label.append(input);
            form.append(label);
            return input;
        };
        form.append(element('div', 'pult-edit-title', 'Редактировать'));
        const name = field('Название', title), url = field('Адрес', address);
        const error = element('div', 'pult-edit-error');
        const buttons = element('div', 'pult-edit-buttons');
        const cancel = element('button', 'pult-edit-button', 'Отмена'), ok = element('button', 'pult-edit-button main', 'Сохранить');
        cancel.type = 'button';
        ok.type = 'submit';
        cancel.addEventListener('click', closeDialog);
        url.addEventListener('input', () => { error.textContent = ''; });
        buttons.append(ok, cancel);
        form.append(error, buttons);
        form.addEventListener('submit', event => {
            event.preventDefault();
            const href = parseUrl(url.value);
            if (!href) {
                error.textContent = 'Проверьте адрес сайта';
                url.focus();
                return;
            }
            closeDialog();
            save(name.value.trim(), href);
        });
        // клики и клавиши окна не доходят до страницы
        for (const type of ['click', 'mousedown', 'keyup', 'keypress']) form.addEventListener(type, event => event.stopPropagation());
        dialog.addEventListener('mousedown', closeDialog);
        dialog.append(form);
        document.body.append(dialog);
        name.focus();
        name.select();
    }

    // services: { getTile(id), getTitle(tile), save(tile, title, url), remove(tile) }
    window.initPultMenu = function(services) {
        document.addEventListener('contextmenu', event => {
            const target = event.target.closest ? event.target : event.target.parentElement;
            if (!target || target.closest('input, textarea, [contenteditable]')) {
                closeMenu();
                return; // обычное меню: вставить, копировать
            }
            event.preventDefault();
            if (target.closest('.pult-menu')) return;
            closeMenu();
            if (dialog || document.querySelector('.ngdialog') || target.closest('.add-button')) return;

            const node = target.closest('.tile-item');
            const tile = node && services.getTile(node.getAttribute('data-highlight'));
            if (tile) {
                const options = node.querySelector('.tile-control-button.options');
                const isSite = tile.type === 'site';
                const link = node.querySelector('a.tile-link[href]');
                const url = tile.url || (link && link.href);
                showMenu(event.clientX, event.clientY, [
                    { title: 'Открыть в новой вкладке', run: url && (() => chrome.tabs.create({ url, active: false })) },
                    { title: 'Редактировать', run: isSite ? () => showEditor(services.getTitle(tile), tile.url, (title, href) => services.save(tile, title, href))
                        : options && (() => options.click()) },
                    { title: 'Удалить', run: () => services.remove(tile) }
                ]);
                return;
            }
            const settings = document.querySelector('.settings-shortcut button');
            if (settings) showMenu(event.clientX, event.clientY, [{ title: 'Настройки пульта', run: () => settings.click() }]);
        });
        const outside = event => { if (menu && !menu.contains(event.target)) closeMenu(); };
        document.addEventListener('mousedown', outside, true);
        document.addEventListener('wheel', outside, { capture: true, passive: true });
        document.addEventListener('scroll', outside, true);
        window.addEventListener('blur', closeMenu);
        window.addEventListener('resize', closeMenu);
        document.addEventListener('keydown', event => {
            if (menu) {
                const step = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last', Tab: event.shiftKey ? -1 : 1 }[event.key];
                if (step) move(step);
                else if (event.key === 'Escape') closeMenu();
                else return;
            } else if (dialog && event.key === 'Escape') {
                closeDialog();
            } else {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
        }, true);
    };
})();
