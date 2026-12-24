// ВСЕ внешние адреса расширения — в одном месте.
// Если какой-то сервис сменил API, достаточно поправить адрес здесь.
// Ключи приложений — те же, что были вшиты в Амиго 2017 года; их можно заменить своими
// в настройках панели → «Соцсети» (без правки файлов).

export const OK = {
  site: 'https://ok.ru/', mobile: 'https://m.ok.ru/', messages: 'https://ok.ru/messages',
  authorize: 'https://connect.ok.ru/oauth/authorize',   // в Амиго: http://www.odnoklassniki.ru/oauth/authorize
  api: 'https://api.ok.ru/fb.do',                       // в Амиго: http://api.odnoklassniki.ru/fb.do
  redirect: 'http://api.ok.ru/blank.html',
  scope: 'LONG_ACCESS_TOKEN;VALUABLE_ACCESS;SET_STATUS;PHOTO_CONTENT;MESSAGING',
  keys: { client_id: '1136009984', public_key: 'CBAECHLEEBABABABA' }
};

export const MM = {
  site: 'https://my.mail.ru/', mobile: 'https://m.my.mail.ru/', messages: 'https://my.mail.ru/my/messages',
  authorize: 'https://connect.mail.ru/oauth/authorize',
  token: 'https://connect.mail.ru/oauth/token',
  // Амиго ходил через свой прокси http://amigo.appsmail.ru/platform/api (без шифрования) — здесь официальный адрес
  api: ['https://www.appsmail.ru/platform/api'],
  redirect: 'https://connect.mail.ru/oauth/success.html',
  scope: 'photos guestbook stream messages events',
  keys: { client_id: '681201', private_key: 'f4caa513983ee3353e3ed2e66bc7b2c9', secret_key: '77e54924393b6496f0be63e5e061f649' }
};

export const VK = { site: 'https://vk.com/', mobile: 'https://m.vk.com/', messages: 'https://vk.com/im' };

// Фоновые запросы и звук разрешены только к этим доменам (правила в sw.js)
export const DOMAINS = ['vk.com', 'vk.ru', 'vk.me', 'userapi.com', 'vkuser.net', 'vkuseraudio.net', 'ok.ru', 'connect.mail.ru', 'appsmail.ru', 'x.com'];
export const AD_DOMAINS = ['ad.mail.ru', 'r.mail.ru', 'top-fwz1.mail.ru', 'ads.vk.com', 'ad.vk.com', 'ads.vk.ru', 'ad.vk.ru', 'adv.vk.com', 'adv.vk.ru', 'stats.vk-portal.net', 'mc.yandex.ru', 'privacy-cs.mail.ru'];
