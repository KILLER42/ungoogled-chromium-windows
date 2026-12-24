// Звуковой движок. Живёт в offscreen-документе, чтобы музыка играла при закрытых окнах.
(() => {
  const audio = document.getElementById('audio');
  let hls = null;
  let key = null;
  let lastTick = 0;
  let switching = false;
  let failed = false;
  let loadId = 0;        // номер загрузки из фона: ошибки старых загрузок фон отбрасывает
  let curUrl = '';
  let loadStarted = 0;

  const send = (ev, data = {}) => {
    if (ev === 'error') {
      if (failed) return Promise.resolve();   // одна загрузка — одна ошибка
      failed = true; switching = false;
    }
    return chrome.runtime.sendMessage({ target: 'bg', ev, key, load: loadId, ...data }).catch(() => {});
  };

  // ---------- подробности об ошибке ----------
  const MEDIA_ERR = { 1: 'прервано', 2: 'сеть', 3: 'декодирование', 4: 'формат/источник не поддерживается' };
  const NET = ['EMPTY', 'IDLE', 'LOADING', 'NO_SOURCE'];
  const shortUrl = u => { try { const x = new URL(u); const f = x.pathname.split('/').pop(); return x.hostname + '/…/' + f.slice(-40); } catch (e) { return String(u).slice(0, 60); } };
  async function probe(url) {
    // Пробный запрос первых байтов: что на самом деле отвечает сервер
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 4000);
    const t0 = Date.now();
    try {
      const r = await fetch(url, { headers: { Range: 'bytes=0-15' }, signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
      const buf = new Uint8Array(await r.arrayBuffer()).slice(0, 4);
      const magic = Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
      const kind = /^494433|^fff[2-b]/.test(magic) ? 'mp3' : /^2345/.test(magic) ? 'm3u8' : /^3c/.test(magic) ? 'html' : magic || 'пусто';
      return `HTTP ${r.status}, ${r.headers.get('content-type') || 'без типа'}, размер ${r.headers.get('content-range') || r.headers.get('content-length') || '?'}, начало: ${kind}` +
        (r.redirected ? `, перенаправлен на ${shortUrl(r.url)}` : '') + `, ${Date.now() - t0} мс`;
    } catch (e) {
      return `запрос не прошёл: ${e.name === 'AbortError' ? 'таймаут 4 с' : e.message}`;
    } finally { clearTimeout(tm); }
  }
  async function reportError(base) {
    if (failed) return;
    failed = true; switching = false;           // блокируем повторные сообщения, пока собираем данные
    const url = curUrl, id = loadId;
    const e = audio.error;
    const parts = [base];
    if (e) parts.push(`MediaError ${e.code} (${MEDIA_ERR[e.code] || '?'})${e.message ? ': ' + e.message : ''}`);
    parts.push(`network=${NET[audio.networkState] || audio.networkState}, ready=${audio.readyState}, через ${Date.now() - loadStarted} мс`);
    parts.push(`адрес: ${shortUrl(url)}`);
    const pr = url ? await probe(url) : 'нет адреса';
    parts.push(`проверка: ${pr}`);
    const detail = parts.join('; ');
    console.warn('[player]', detail);
    if (id !== loadId) return;                   // уже грузится другой трек
    failed = false;                              // разрешаем отправку ровно одного сообщения
    send('error', { message: base, detail, status: (pr.match(/^HTTP (\d+)/) || [])[1] | 0 });
  }

  function buffered() {
    const b = audio.buffered, d = audio.duration;
    if (!b.length || !isFinite(d) || !d) return 0;
    let end = 0; for (let i = 0; i < b.length; i++) end = Math.max(end, b.end(i));
    return Math.min(1, end / d);
  }
  function tick(force) {
    const now = Date.now();
    if (!force && now - lastTick < 500) return;
    lastTick = now;
    send('time', { time: audio.currentTime, duration: audio.duration, buffered: buffered() });
  }

  function destroy() {
    if (hls) { hls.destroy(); hls = null; }
    audio.removeAttribute('src');
    audio.load();
  }

  // hls.js (600 КБ) нужен только для HLS-потоков — загружаем при первом таком треке
  let hlsLib = null;
  function loadHls() {
    if (window.Hls) return Promise.resolve();
    if (!hlsLib) hlsLib = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = 'lib/hls.min.js';
      sc.onload = resolve;
      sc.onerror = () => { hlsLib = null; reject(new Error('не загрузился hls.js')); };
      document.head.append(sc);
    });
    return hlsLib;
  }

  let loadCalls = 0;
  async function load(msg) {
    const mine = ++loadCalls;   // более поздняя команда load отменяет эту, пока грузится hls.js
    if (/\.m3u8(\?|$)/i.test(msg.url) && !window.Hls) {
      try { await loadHls(); } catch (e) { if (mine !== loadCalls) return; loadId = msg.load || 0; key = msg.key; curUrl = msg.url; failed = false; return reportError(e.message); }
      if (mine !== loadCalls) return;
    }
    switching = true;
    failed = false;
    destroy();
    key = msg.key;
    loadId = msg.load || 0;
    curUrl = msg.url;
    loadStarted = Date.now();
    audio.volume = Math.max(0, Math.min(1, msg.volume == null ? 1 : msg.volume));
    const isHls = /\.m3u8(\?|$)/i.test(msg.url);
    const startAt = msg.at || 0;
    if (isHls && window.Hls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: false, maxBufferLength: 30, startPosition: startAt > 0 ? startAt : -1, manifestLoadingMaxRetry: 2, fragLoadingMaxRetry: 3 });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
        const code = data.response && data.response.code;
        const msgText = code ? `сервер ответил ${code}` : (data.details || 'ошибка потока');
        if (failed) return;
        failed = true; switching = false;
        const detail = `HLS: ${data.type}/${data.details}${code ? ', HTTP ' + code : ''}; адрес: ${shortUrl((data.frag && data.frag.url) || (data.context && data.context.url) || curUrl)}`;
        console.warn('[player]', detail);
        failed = false;
        send('error', { message: msgText, detail, status: code | 0 });
      });
      hls.loadSource(msg.url);
      hls.attachMedia(audio);
    } else {
      audio.src = msg.url;
      if (startAt > 0) audio.addEventListener('loadedmetadata', () => { audio.currentTime = startAt; }, { once: true });
    }
    setMeta(msg.meta);
    // NotSupportedError дублирует событие error у <audio> — его обрабатывает reportError
    audio.play().catch(e => { if (e.name !== 'AbortError' && e.name !== 'NotSupportedError') reportError(e.name + ': ' + e.message); });
  }

  function setMeta(meta) {
    if (!('mediaSession' in navigator) || !meta) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: meta.title || '', artist: meta.artist || '',
        artwork: meta.cover ? [{ src: meta.cover, sizes: '300x300' }] : []
      });
    } catch (e) {}
  }
  if ('mediaSession' in navigator) {
    for (const a of ['play', 'pause', 'nexttrack', 'previoustrack']) {
      try {
        navigator.mediaSession.setActionHandler(a, () => send('media', { action: a === 'nexttrack' ? 'next' : a === 'previoustrack' ? 'prev' : a }));
      } catch (e) {}
    }
  }

  audio.addEventListener('playing', () => { switching = false; send('playing'); tick(true); });
  audio.addEventListener('waiting', () => send('waiting'));
  audio.addEventListener('pause', () => { if (!audio.ended && !switching) send('paused'); });
  audio.addEventListener('timeupdate', () => tick(false));
  audio.addEventListener('ended', () => { tick(true); send('ended'); });
  audio.addEventListener('error', () => {
    if (hls || !audio.getAttribute('src')) return;
    const e = audio.error;
    reportError(e ? `ошибка воспроизведения (${e.code}: ${MEDIA_ERR[e.code] || '?'})` : 'ошибка воспроизведения');
  });

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.target !== 'offscreen') return false;
    switch (msg.cmd) {
      case 'has': reply({ loaded: !failed && key === msg.key && !!(hls || audio.getAttribute('src')) }); break;
      case 'load': load(msg); reply({ ok: true }); break;
      case 'resume': audio.play().then(() => reply({ ok: true }), e => { send('error', { message: e.message }); reply({ ok: false }); }); return true;
      case 'pause': switching = false; audio.pause(); reply({ ok: true }); break;
      case 'stop': audio.pause(); destroy(); key = null; reply({ ok: true }); break;
      case 'seek': if (isFinite(msg.time)) audio.currentTime = msg.time; tick(true); reply({ ok: true }); break;
      case 'volume': audio.volume = Math.max(0, Math.min(1, msg.volume)); reply({ ok: true }); break;
      default: reply({ ok: false });
    }
    return false;
  });
})();
