// Геолокация во время смены. На телефоне — плагин фоновой геолокации
// (@capacitor-community/background-geolocation): точки идут и при выключенном
// экране, на Android — через foreground-сервис с постоянным уведомлением
// «Идёт передача геолокации». В браузере — navigator.geolocation (только пока
// вкладка открыта).
//
// Точка сохраняется раз в 15 секунд (интервал приходит с сервера), см. docs/decisions.md.
import { registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { isNative } from './platform.js';

const BackgroundGeolocation = registerPlugin('BackgroundGeolocation');

const WEAK_ACCURACY_M = 100; // хуже — «Слабый сигнал GPS»
const NO_FIX_MS = 60_000; // столько без точки — тоже «слабый сигнал»

let watcherId = null;
let webWatch = null;
let timer = null;
let last = null; // последняя точка от системы
let lastSavedAt = 0;
let status = 'idle';
let handlers = null;

function setStatus(s) {
  if (s === status) return;
  status = s;
  handlers?.onStatus?.(s);
}

function onLocation(loc) {
  last = loc;
  setStatus(loc.accuracy > WEAK_ACCURACY_M ? 'weak' : 'ok');
  handlers?.onPosition?.(loc);
  const interval = (handlers?.intervalSec || 15) * 1000;
  if (loc.time - lastSavedAt >= interval - 500) {
    lastSavedAt = loc.time;
    handlers?.onPoint?.({ lat: loc.lat, lng: loc.lng, time: loc.time });
  }
}

function onError(err) {
  const code = err?.code || '';
  if (code === 'NOT_AUTHORIZED' || code === 1 || /denied|disabled|not authorized|location services/i.test(err?.message || '')) setStatus('off');
  else setStatus('weak');
}

/**
 * Начинает запись пути. handlers: onPoint({lat,lng,time}), onPosition(loc),
 * onStatus('ok'|'weak'|'off'), intervalSec, title, text.
 */
export async function startTracking(h) {
  await stopTracking();
  handlers = h;
  lastSavedAt = 0;
  status = 'idle';
  if (isNative) {
    watcherId = await BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: h.title || 'Geoxer · смена идёт',
        backgroundMessage: h.text || 'Идёт передача геолокации',
        requestPermissions: true,
        stale: false,
        distanceFilter: 0
      },
      (location, error) => {
        if (error) return onError(error);
        if (location) onLocation({ lat: location.latitude, lng: location.longitude, accuracy: location.accuracy, time: location.time || Date.now() });
      }
    );
  } else if ('geolocation' in navigator) {
    webWatch = navigator.geolocation.watchPosition(
      (p) => onLocation({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, time: p.timestamp || Date.now() }),
      onError,
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
    );
  }
  // Телефон стоит на месте или нет сигнала: система может молчать. Раз в 15 с
  // повторяем последнюю точку (чтобы оператор не видел «нет связи», пока
  // сотрудник у двери) и следим за пропажей сигнала.
  const startedAt = Date.now();
  timer = setInterval(() => {
    const now = Date.now();
    if (!last) {
      // Первой точки так и нет (ждём разрешение или спутники).
      if (now - startedAt > NO_FIX_MS && status === 'idle') setStatus('weak');
      return;
    }
    if (now - last.time > NO_FIX_MS && status !== 'off') setStatus('weak');
    const interval = (handlers?.intervalSec || 15) * 1000;
    if (now - lastSavedAt >= interval && now - last.time < 5 * 60_000 && status !== 'off') {
      lastSavedAt = now;
      handlers?.onPoint?.({ lat: last.lat, lng: last.lng, time: now });
    }
  }, 5000);
}

export async function stopTracking() {
  if (timer) clearInterval(timer);
  timer = null;
  if (watcherId) {
    const id = watcherId;
    watcherId = null;
    await BackgroundGeolocation.removeWatcher({ id }).catch(() => {});
  }
  if (webWatch !== null) {
    navigator.geolocation.clearWatch(webWatch);
    webWatch = null;
  }
  handlers = null;
  status = 'idle';
}

export const isTracking = () => !!(watcherId || webWatch !== null);
export const lastLocation = () => last;

/**
 * Текущее место перед «Начать смену». Бросает { code: 'off' }, если геолокация
 * выключена или запрещена (смену тогда начать нельзя).
 */
export async function currentPosition() {
  try {
    if (isNative) {
      let perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted') perm = await Geolocation.requestPermissions({ permissions: ['location'] });
      if (perm.location === 'denied') throw { code: 'off' };
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
      return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, time: p.timestamp };
    }
    return await new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) return reject({ code: 'off' });
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, time: p.timestamp }),
        (e) => reject({ code: e.code === 1 ? 'off' : 'weak' }),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }
      );
    });
  } catch (e) {
    if (e?.code === 'off' || e?.code === 'weak') throw e;
    const msg = String(e?.message || e || '');
    throw { code: /denied|disabled|not authorized|services|permission/i.test(msg) ? 'off' : 'weak' };
  }
}

/** Открыть настройки приложения в системе (включить геолокацию). */
export async function openLocationSettings() {
  if (isNative) await BackgroundGeolocation.openSettings().catch(() => {});
}
