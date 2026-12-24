// Replacements for APIs that only the Amigo browser exposed to this page:
//  - chrome.bookmarkManagerPrivate (copy / cut / paste / canPaste / removeTrees)
//  - chrome.bookmarks.export / import (HTML bookmark files)
// Implemented with the public chrome.bookmarks API. Everything stays local.
(function () {
    'use strict';
    var B = chrome.bookmarks;
    var CLIPBOARD_KEY = 'bookmarks_clipboard';

    function getClipboard() {
        try { return JSON.parse(localStorage.getItem(CLIPBOARD_KEY)); } catch (e) { return null; }
    }
    function done(cb, value) { if (typeof cb === 'function') { cb(value); } }

    function copyTree(node, parentId) {
        return B.create({ parentId: parentId, title: node.title, url: node.url }).then(function (created) {
            var children = node.children || [];
            return children.reduce(function (p, child) {
                return p.then(function () { return copyTree(child, created.id); });
            }, Promise.resolve());
        });
    }

    function sequential(ids, fn) {
        return ids.reduce(function (p, id) {
            return p.then(function () { return fn(id); }).catch(function (e) { console.warn(e); });
        }, Promise.resolve());
    }

    var privateApi = {
        copy: function (ids, cb) {
            localStorage.setItem(CLIPBOARD_KEY, JSON.stringify({ mode: 'copy', ids: ids }));
            done(cb);
        },
        cut: function (ids, cb) {
            localStorage.setItem(CLIPBOARD_KEY, JSON.stringify({ mode: 'cut', ids: ids }));
            done(cb);
        },
        canPaste: function (parentId, cb) {
            var clip = getClipboard();
            done(cb, !!(clip && clip.ids && clip.ids.length));
        },
        paste: function (parentId, selectedIds, cb) {
            var clip = getClipboard();
            if (!clip || !clip.ids) { done(cb); return; }
            sequential(clip.ids, function (id) {
                if (clip.mode === 'cut') {
                    return B.move(id, { parentId: parentId });
                }
                return B.getSubTree(id).then(function (nodes) { return copyTree(nodes[0], parentId); });
            }).then(function () {
                if (clip.mode === 'cut') { localStorage.removeItem(CLIPBOARD_KEY); }
                done(cb);
            });
        },
        removeTrees: function (ids, cb) {
            sequential(ids, function (id) { return B.removeTree(id); }).then(function () { done(cb); });
        }
    };

    // ---------- export: Netscape bookmark file (the format every browser imports) ----------
    function esc(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function secs(ms) { return ms ? ' ADD_DATE="' + Math.floor(ms / 1000) + '"' : ''; }
    function nodeToHtml(node, indent, isToolbar) {
        var pad = new Array(indent + 1).join('    ');
        if (node.url) {
            return pad + '<DT><A HREF="' + esc(node.url) + '"' + secs(node.dateAdded) + '>' + esc(node.title) + '</A>\n';
        }
        var out = pad + '<DT><H3' + secs(node.dateAdded) + (isToolbar ? ' PERSONAL_TOOLBAR_FOLDER="true"' : '') + '>' + esc(node.title) + '</H3>\n';
        out += pad + '<DL><p>\n';
        (node.children || []).forEach(function (child) { out += nodeToHtml(child, indent + 1, false); });
        return out + pad + '</DL><p>\n';
    }
    function exportBookmarks() {
        return B.getTree().then(function (tree) {
            var html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<!-- This is an automatically generated file. -->\n' +
                '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n';
            (tree[0].children || []).forEach(function (root) {
                html += nodeToHtml(root, 1, root.id === '1');
            });
            html += '</DL><p>\n';
            var d = new Date();
            var name = 'bookmarks_' + [ d.getDate(), d.getMonth() + 1, d.getFullYear() ].map(function (n) { return n < 10 ? '0' + n : n; }).join('_') + '.html';
            var url = URL.createObjectURL(new Blob([ html ], { type: 'text/html' }));
            var a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        });
    }

    // ---------- import: into a new folder in "Другие закладки" ----------
    function importList(dl, parentId) {
        var items = Array.prototype.filter.call(dl.children, function (el) { return el.tagName === 'DT'; });
        return items.reduce(function (p, dt) {
            return p.then(function () {
                var link = dt.querySelector(':scope > A');
                var folder = dt.querySelector(':scope > H3');
                if (link) {
                    var href = link.getAttribute('href') || '';
                    if (!/^(https?|ftp|file|chrome|javascript):/i.test(href)) { return; }
                    return B.create({ parentId: parentId, title: link.textContent, url: href });
                }
                if (folder) {
                    var sub = dt.querySelector(':scope > DL');
                    if (!sub && dt.nextElementSibling && dt.nextElementSibling.tagName === 'DL') { sub = dt.nextElementSibling; }
                    return B.create({ parentId: parentId, title: folder.textContent }).then(function (created) {
                        return sub ? importList(sub, created.id) : null;
                    });
                }
            }).catch(function (e) { console.warn(e); });
        }, Promise.resolve());
    }
    function importBookmarks() {
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = '.html,.htm,text/html';
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', function () {
            var file = input.files && input.files[0];
            input.remove();
            if (!file) { return; }
            file.text().then(function (text) {
                var doc = new DOMParser().parseFromString(text, 'text/html');
                var dl = doc.querySelector('DL');
                if (!dl) { alert('В файле не найдены закладки.'); return; }
                return B.create({ parentId: '2', title: 'Импортированные закладки' }).then(function (folder) {
                    return importList(dl, folder.id);
                });
            });
        });
        input.click();
        return Promise.resolve();
    }

    window.__bookmarksShim = { privateApi: privateApi, exportBookmarks: exportBookmarks, importBookmarks: importBookmarks };
})();
