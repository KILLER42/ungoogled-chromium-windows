// Журнал запросов расширения: показывается в настройках → «Диагностика».
// Хранится только в памяти браузера и никуда не отправляется. Токены, подписи и ключи вырезаются.
const KEY = 'amigo_diag';
const SECRET = /((?<!\w)(?:access_token|refresh_token|session_key|session_secret_key|client_secret|token|sig|code|oauth_[a-z_]+|MailAPIToken|x_mailru_vid|key)["']?\s*[=:]\s*["']?)([^&"'\s,}]{4,})/gi;
export const clean = s => String(s).replace(SECRET, '$1***').replace(/([\w.+-]{2})[\w.+-]*@/g, '$1***@');
let queue = Promise.resolve();
export function diag(area, text, ok = false) {
  const row = { t: Date.now(), area, ok, text: clean(text).slice(0, 600) };
  queue = queue.then(async () => {
    const log = (await chrome.storage.session.get(KEY))[KEY] || [];
    const last = log[log.length - 1];
    if (last && last.area === area && last.text === row.text) { last.n = (last.n || 1) + 1; last.t = row.t; }
    else log.push(row);
    await chrome.storage.session.set({ [KEY]: log.slice(-150) });
  }).catch(() => {});
}
export const getDiag = async () => (await chrome.storage.session.get(KEY))[KEY] || [];
export const clearDiag = () => chrome.storage.session.remove(KEY);

// Запрос JSON с таймаутом; каждая неудача подробно пишется в журнал
export async function requestJson(area, url, opts = {}) {
  const short = url.split('?')[0];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 15000);
  let res, text;
  try {
    res = await fetch(url, { credentials: 'omit', ...opts, signal: ctrl.signal });
    text = await res.text();
  } catch (e) {
    const why = e.name === 'AbortError' ? 'сервер не ответил за 15 с' : 'нет связи (' + e.message + ')';
    diag(area, `${short}: ${why}`);
    throw Object.assign(new Error(why), { network: true });
  } finally { clearTimeout(timer); }
  let json;
  try { json = JSON.parse(text); }
  catch (e) {
    diag(area, `${short}: HTTP ${res.status}, ответ не JSON: ${text.slice(0, 200)}`);
    throw Object.assign(new Error(`неожиданный ответ сервера (HTTP ${res.status})`), { status: res.status, text });
  }
  if (!res.ok) diag(area, `${short}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return { status: res.status, ok: res.ok, json };
}
