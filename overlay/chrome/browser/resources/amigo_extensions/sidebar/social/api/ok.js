// Одноклассники: OAuth (implicit) и методы fb.do из Амиго. Чат Амиго работал по XMPP через
// встроенный в браузер Амиго chrome.xmpp — в Chromium его нет, поэтому сообщения открываются на сайте.
import { OK } from '../../common/api-config.js';
import { requestJson, diag } from '../../common/diag.js';
import { md5, authWindow, loadAuth, saveAuth, appKeys, query, NotConnected } from './common.js';
const AREA = 'Одноклассники';

async function call(method, params = {}, post) {
  const auth = await loadAuth('ok'); if (!auth) throw new NotConnected();
  const keys = await appKeys('ok', OK.keys);
  const p = { ...params, method, application_key: keys.public_key, format: 'json' };
  p.sig = md5(Object.keys(p).sort().map(k => k + '=' + p[k]).join('') + auth.secret);
  p.access_token = auth.token;
  const { json } = post ? await requestJson(AREA, OK.api, { method: 'POST', body: new URLSearchParams(p) }) : await requestJson(AREA, OK.api + '?' + query(p));
  if (json && json.error_code) {
    diag(AREA, `${method}: ошибка ${json.error_code} ${json.error_msg || ''}`);
    if ([100, 102, 103].includes(json.error_code) && /session|token|auth/i.test(json.error_msg || '') || [102, 103].includes(json.error_code)) { await saveAuth('ok', null); throw new NotConnected('Вход устарел, подключитесь заново.'); }
    throw new Error(`ОК: ${json.error_msg || 'ошибка ' + json.error_code}`);
  }
  return json;
}
const FIELDS = Object.entries({
  user: ['uid', 'name', 'pic_1', 'pic_3', 'pic128x128', 'gender', 'url_profile'],
  feed: ['photo_main', 'post_status', 'pattern', 'date', 'date_ms', 'group', 'message', 'object_ids', 'object_type', 'owner_ids', 'type', 'actor_refs', 'friend_refs', 'target_refs', 'album_refs', 'owner_refs', 'photo_refs', 'post_refs', 'feed_owner_refs', 'like_summary', 'actions'],
  photo: ['id', 'user_id', 'album_id', 'pic320min', 'pic640x480', 'like_summary', 'comments_count'],
  group_photo: ['*'], group_album: ['*'], user_album: ['*'], status: ['*'], group: ['*'], video: ['*'], media_topic: ['*'], poll: ['*'], app: ['*'], present: ['*']
}).flatMap(([g, a]) => a.map(f => g + '.' + f)).join(',');
// {user:123}Имя{user} → имя
const plain = t => String(t || '').replace(/\{(\w+):[^}]*\}([\s\S]*?)\{\1\}/g, '$2');
const https = u => u && String(u).replace(/^http:/, 'https:');

function parse(r) {
  const map = new Map();
  for (const [kind, list] of Object.entries(r.entities || {})) for (const e of list || []) if (e && e.ref) map.set(e.ref, { ...e, _k: kind });
  const get = x => map.get(x);
  const person = e => !e ? { name: 'Одноклассники', url: OK.site } : e._k === 'groups' ? { id: e.uid, name: e.name, pic: e.picAvatar, group: true, url: OK.site + (e.shortname || 'group/' + e.uid) } : { id: e.uid, name: e.name, pic: e.pic128x128 || e.pic_3 || e.pic_1, url: https(e.url_profile) || OK.site + 'profile/' + e.uid };
  const photo = e => e && { type: 'photo', src: e.pic640x480 || e.pic320min, url: OK.site + (e.group_id ? `group/${e.group_id}/` : `profile/${e.user_id}/`) + (e.album_id ? `album/${e.album_id}/${e.id}` : 'pphoto/' + e.id) };
  const video = e => e && { type: 'video', src: e.thumbnail_url, url: https(e.url) || OK.site + 'video/' + e.id, title: e.title };
  return (r.feeds || []).map(f => {
    const first = n => get((f[n] || [])[0]);
    const actor = first('actor_refs') || first('feed_owner_refs'), owner = first('owner_refs');
    const topic = first('post_refs') || (f.target_refs || []).map(get).find(e => e && e._k === 'media_topics');
    const texts = [], att = (f.photo_refs || []).map(get).map(photo);
    for (const m of topic && topic.media || []) {
      if (m.type === 'text') texts.push(m.text);
      else if (m.type === 'link') att.push({ type: 'link', url: m.url, title: m.title, desc: m.description });
      else if (/photo/.test(m.type)) att.push(...(m.photo_refs || []).map(get).map(photo));
      else if (/^movie/.test(m.type)) att.push(...(m.movie_refs || []).map(get).map(video));
      else if (m.type === 'poll') { const p = get((m.poll_refs || [])[0]); if (p) att.push({ type: 'poll', title: p.question, options: (p.answers || []).map(a => ({ text: a.text })) }); }
    }
    for (const e of (f.target_refs || []).map(get)) { if (e && /photos$/.test(e._k)) att.push(photo(e)); else if (e && e._k === 'videos') att.push(video(e)); }
    for (const e of (f.friend_refs || []).map(get)) if (e) { const q = person(e); att.push({ type: 'person', title: q.name, url: q.url, src: q.pic }); }
    const like = topic && topic.like_summary || f.like_summary || {}, inGroup = owner && owner._k === 'groups' && owner !== actor;
    const ownerP = person((topic && get(topic.owner_ref)) || owner || actor);
    return { id: `${f.pattern}_${f.date_ms || f.date}_${(f.actor_refs || f.feed_owner_refs || [])[0]}`, author: person(actor || owner), date: f.date_ms || Date.parse(f.date) || 0,
      story: topic ? (inGroup ? 'в группе «' + ownerP.name + '»' : '') : plain(f.message), text: texts.join('\n'), attachments: att.filter(Boolean),
      url: topic ? `${ownerP.url}/${ownerP.group ? 'topic' : 'statuses'}/${topic.id}` : ownerP.url, topicId: topic && topic.id, topicType: ownerP.group ? 'GROUP_TOPIC' : 'USER_STATUS',
      likeId: like.like_id, likes: like.like_id ? { count: like.count || 0, mine: !!like.self, can: true } : null, comments: { can: !!topic, count: 0 } };
  });
}
export default {
  id: 'ok', title: 'Одноклассники', site: OK.site, mobile: OK.mobile, messages: OK.messages, maxText: 5000, hasChat: false,
  connected: async () => !!(await loadAuth('ok')),
  async connect() {
    const keys = await appKeys('ok', OK.keys);
    const url = OK.authorize + '?' + query({ client_id: keys.client_id, scope: OK.scope, response_type: 'token', redirect_uri: OK.redirect, layout: 'w' });
    const p = await authWindow(AREA, url, /^https?:\/\/api\.(ok|odnoklassniki)\.ru\/blank\.html/, 580, 520);
    const token = p.get('access_token'), secret = p.get('session_secret_key') || p.get('oauth_token_secret');
    if (!token || !secret) { diag(AREA, 'в адресе возврата нет токена, есть только: ' + [...p.keys()].join(', ')); throw new Error('ОК не вернул токен'); }
    await saveAuth('ok', { token, secret });
  },
  disconnect: () => saveAuth('ok', null),
  async me() { const u = await call('users.getCurrentUser', { fields: 'uid,name,pic_1,pic_3,url_profile' }); return { id: u.uid, name: u.name, pic: u.pic_3 || u.pic_1, url: https(u.url_profile) || OK.site }; },
  async feed(anchor) { const r = await call('stream.get', { count: 20, fields: FIELDS, patterns: 'FRIENDSHIP,JOIN,PHOTO,POST,PRESENT,CONTENT', ...(anchor && { anchor }) }); return { items: parse(r), next: r.has_more === false ? null : r.anchor || null }; },
  async like(it) { const r = await call(it.likes.mine ? 'like.unlike' : 'like.like', { like_id: it.likeId }, true); it.likes.mine = !it.likes.mine; it.likes.count = r.summary && r.summary.count !== undefined ? r.summary.count : it.likes.count + (it.likes.mine ? 1 : -1); },
  comment: (it, text) => call('discussions.addDiscussionComment', { comment: text, entityType: it.topicType, entityId: it.topicId }, true),
  publish: (text, link) => call('mediatopic.post', { type: 'USER_STATUS', attachment: JSON.stringify({ media: [...(text ? [{ type: 'text', text }] : []), ...(link ? [{ type: 'link', url: link }] : [])] }) }, true)
};
export { parse as parseOk };
