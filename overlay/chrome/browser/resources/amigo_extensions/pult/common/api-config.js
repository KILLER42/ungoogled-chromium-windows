// Внешние адреса почты Mail.ru — в одном месте.
// Если какой-то сервис сменил API, достаточно поправить адрес здесь.

export const MAIL = {
  // список ящиков и общий счётчик (пробуются по очереди)
  accounts: ['https://portal.mail.ru/NaviData', 'https://mc-portal.mail.ru/NaviData'],
  // токен: <base>/api/v1/tokens, папки: <base>/api/v1/folders, письма: <base>/api/v1/messages/status/unread
  // (токен из NaviData и адрес checker-amigo-api.e.mail.ru, как в Амиго, сервер больше не принимает)
  bases: ['https://mailru-checker-api.e.mail.ru', 'https://e.mail.ru'],
  // выдаёт cookie почты, если вход выполнен на другом сайте Mail.ru (ответ «nosdc»)
  sdc: 'https://auth.mail.ru/sdc',
  avatar: 'https://filin.mail.ru/pic?width=90&height=90&email=',
  inbox: 'https://e.mail.ru/inbox/',
  login: 'https://e.mail.ru/login',
  compose: 'https://e.mail.ru/compose/',
  read: 'https://e.mail.ru/cgi-bin/readmsg?id=',
  switchAccount: 'https://auth.mail.ru/cgi-bin/auth'
};

// Хосты, к которым разрешены фоновые запросы (см. common/net-rules.js).
// Рекламные и счётные адреса Mail.ru там же блокируются с более высоким приоритетом.
export const MODULE_DOMAINS = ['e.mail.ru', 'mc-portal.mail.ru', 'portal.mail.ru', 'filin.mail.ru', 'auth.mail.ru'];
