// Русские форматы: числа, расстояния, длительности, склонения.

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

export const ordersWord = (n) => plural(n, 'заказ', 'заказа', 'заказов');

export function km(m) {
  if (m == null) return '';
  if (m < 1000) return `${Math.round(m / 10) * 10} м`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} км`;
}

export function duration(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} мин`;
  return `${h} ч ${String(m).padStart(2, '0')} мин`;
}

/** «3:18» — сколько идёт смена. */
export function elapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Часы и минуты момента ISO в часовом поясе организации. */
export function hm(iso, tz) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz || undefined }).format(new Date(iso));
}

/** Минуты от полуночи «сейчас» в часовом поясе организации. */
export function minutesNow(ms, tz) {
  const s = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz || undefined }).format(new Date(ms));
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

export const toMin = (hhmm) => {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function windowText(stop) {
  if (!stop.windowFrom && !stop.windowTo) return '';
  if (stop.exact || stop.windowFrom === stop.windowTo) return stop.windowFrom || stop.windowTo;
  if (!stop.windowFrom) return `до ${stop.windowTo}`;
  if (!stop.windowTo) return `с ${stop.windowFrom}`;
  return `${stop.windowFrom}–${stop.windowTo}`;
}

const DAYS = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** «сегодня», «завтра», «в пятницу, 5 декабря». */
export function dayLabel(date, today) {
  if (date === today) return 'сегодня';
  const d = new Date(date + 'T12:00:00Z');
  const t = new Date(today + 'T12:00:00Z');
  const diff = Math.round((d - t) / 86400000);
  if (diff === 1) return 'завтра';
  return `в ${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Дата «сегодня» (YYYY-MM-DD) в часовом поясе. */
export function todayIn(ms, tz) {
  const p = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz || undefined }).format(new Date(ms));
  return p;
}

export function initials(name) {
  return (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}

export function haversine(a, b) {
  const R = 6371000;
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function bytes(n) {
  if (!n) return '0 МБ';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} КБ`;
  return `${Math.round(n / 1024 / 1024)} МБ`;
}

export const ROLE_LABEL = { owner: 'Владелец', admin: 'Администратор', operator: 'Оператор', analyst: 'Аналитик', employee: 'Сотрудник' };

/** Причины «Не выполнен» (макет «Почему не выполнен?»). «Другое» — с обязательным комментарием. */
export const FAIL_REASONS = ['Нет дома', 'Неверный адрес', 'Отказ получателя', 'Нет доступа в здание', 'Другое'];
