// HTTP-клиент приложения. Адрес сервера Geoxer у каждой компании свой: его вводит
// сотрудник (или он приходит из диплинка geoxer://). Сессия — токен из
// POST /api/auth/login с client: "app", дальше заголовок Authorization: Bearer.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { syncServerTime } from './clock.js';

// На телефоне запросы к API идут через нативный HTTP Capacitor, а не fetch из
// WebView: когда приложение свёрнуто, Android замораживает сетевые запросы
// и таймеры страницы, и точки пути не уходили бы, пока сотрудник не откроет
// приложение. Нативный запрос и ответ через мост работают и в фоне.
const nativeHttp = Capacitor.isNativePlatform();

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message || 'Ошибка запроса');
    this.status = status;
    this.code = code;
    this.details = details || {};
  }
  get field() { return this.details.field; }
  /** Нет связи с сервером (нет сети, сервер выключен, таймаут). */
  get isNetwork() { return this.status === 0; }
}

let base = '';
let token = null;
const listeners = new Set();

export const setServer = (url) => { base = (url || '').replace(/\/+$/, ''); };
export const getServer = () => base;
export const setToken = (t) => { token = t || null; };

/** Подписка на 401 — сессию завершили (смена пароля, выход на другом устройстве). */
export function onUnauthorized(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function request(method, path, { body, query, timeout = 20000, silent401 = false, server } = {}) {
  let url = (server ?? base) + '/api' + path;
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    const s = qs.toString();
    if (s) url += '?' + s;
  }
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  if (nativeHttp) return nativeRequest(method, url, headers, body, timeout, silent401);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal, cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'network', 'Сервер не отвечает');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return null;
  return handle(res.status, await res.text(), silent401);
}

async function nativeRequest(method, url, headers, body, timeout, silent401) {
  let res;
  try {
    res = await CapacitorHttp.request({
      url, method, headers,
      data: body !== undefined ? JSON.stringify(body) : undefined,
      responseType: 'text',
      connectTimeout: Math.min(timeout, 15000),
      readTimeout: timeout
    });
  } catch {
    throw new ApiError(0, 'network', 'Сервер не отвечает');
  }
  if (res.status === 204) return null;
  const text = typeof res.data === 'string' ? res.data : res.data == null ? '' : JSON.stringify(res.data);
  return handle(res.status, text, silent401);
}

function handle(status, text, silent401) {
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (status < 200 || status >= 300) {
    const err = data?.error || {};
    if ((status >= 502 || status === 0) && !err.code) throw new ApiError(0, 'network', 'Сервер не отвечает');
    const e = new ApiError(status, err.code || 'http_' + status, err.message, err.details);
    if (status === 401 && !silent401) listeners.forEach((fn) => fn(e));
    throw e;
  }
  if (data && typeof data.serverTime === 'string') syncServerTime(data.serverTime);
  return data;
}

const http = {
  get: (p, o) => request('GET', p, o),
  post: (p, body, o) => request('POST', p, { ...o, body: body ?? {} }),
  patch: (p, body, o) => request('PATCH', p, { ...o, body: body ?? {} })
};

const app = (orgId, shiftId) => `/app/orgs/${orgId}/shifts/${shiftId}`;

export const api = {
  auth: {
    login: (email, password) => http.post('/auth/login', { email, password, client: 'app', remember: true }, { silent401: true }),
    logout: () => http.post('/auth/logout', {}, { silent401: true, timeout: 5000 }),
    session: () => http.get('/auth/session'),
    requestReset: (email) => http.post('/auth/password-reset', { email })
  },
  invitations: {
    get: (token, server) => http.get(`/invitations/${token}`, { server }),
    accept: (token, body, server) => http.post(`/invitations/${token}/accept`, { ...body, client: 'app' }, { server })
  },
  me: {
    update: (body) => http.patch('/me', body),
    changePassword: (currentPassword, newPassword) => http.post('/me/password', { currentPassword, newPassword })
  },
  shifts: {
    list: () => http.get('/app/shifts'),
    get: (orgId, shiftId) => http.get(app(orgId, shiftId)),
    start: (orgId, shiftId, body) => http.post(app(orgId, shiftId) + '/start', body),
    points: (orgId, shiftId, points) => http.post(app(orgId, shiftId) + '/points', { points }, { timeout: 30000 }),
    complete: (orgId, shiftId, orderId, body) => http.post(`${app(orgId, shiftId)}/orders/${orderId}/complete`, body, { timeout: 60000 }),
    recalculate: (orgId, shiftId) => http.post(app(orgId, shiftId) + '/recalculate'),
    finish: (orgId, shiftId, body) => http.post(app(orgId, shiftId) + '/finish', body)
  }
};

// ---------- Адрес сервера ----------

const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?(?:\/[^\s]*)?$/i;

/** Приводит ввод к адресу: «geo.company.ru», «10.0.0.5:8080», «https://geo.company.ru/». null — не похоже на адрес. */
export function normalizeServer(input) {
  let s = (input || '').trim();
  if (!s) return null;
  let scheme = null;
  const m = s.match(/^(https?):\/\//i);
  if (m) {
    scheme = m[1].toLowerCase();
    s = s.slice(m[0].length);
  }
  s = s.replace(/\/+$/, '');
  if (!HOST_RE.test(s)) return null;
  return { scheme, host: s.toLowerCase() };
}

/**
 * Проверяет, что по адресу отвечает сервер Geoxer (GET /api/server).
 * Без схемы пробует сначала https, потом http (сервер компании во внутренней сети).
 * Возвращает { url, info } или бросает ApiError с code: unreachable | not_geoxer.
 */
export async function probeServer(input) {
  const n = normalizeServer(input);
  if (!n) throw new ApiError(422, 'invalid', 'Это не похоже на адрес');
  const candidates = n.scheme ? [`${n.scheme}://${n.host}`] : [`https://${n.host}`, `http://${n.host}`];
  let sawSite = false;
  for (const url of candidates) {
    try {
      const info = await request('GET', '/server', { server: url, timeout: 8000, silent401: true });
      if (info && typeof info.name === 'string' && typeof info.version === 'string') return { url, info };
      sawSite = true;
    } catch (e) {
      if (!e.isNetwork) sawSite = true;
    }
  }
  throw new ApiError(0, sawSite ? 'not_geoxer' : 'unreachable', sawSite ? 'По этому адресу нет сервера Geoxer' : 'Сервер не отвечает');
}

/** Адрес для показа: без схемы. */
export const displayServer = (url) => (url || '').replace(/^https?:\/\//, '');
