// Время сервера. Все моменты, которые уходят на сервер (точки пути, отметки,
// начало и конец смены), ставятся по часам сервера: телефон может спешить,
// а в демо-режиме у сервера вообще виртуальные часы. Сдвиг обновляется
// с каждым ответом, где есть serverTime.
// Последний сдвиг хранится, чтобы до первого ответа (и без сети) время было верным.
const KEY = 'geoxer:clockOffset';
let offset = Number(globalThis.localStorage?.getItem(KEY)) || 0;
const listeners = new Set();

export function syncServerTime(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return;
  const next = t - Date.now();
  const changed = Math.abs(next - offset) > 30_000;
  offset = next;
  try { globalThis.localStorage?.setItem(KEY, String(Math.round(offset))); } catch { /* нет места */ }
  if (changed) listeners.forEach((f) => f());
}

/** Вызывается, когда сдвиг заметно изменился (например, после первого ответа сервера). */
export function onClockChange(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}

export const serverNow = () => Date.now() + offset;
export const serverDate = () => new Date(serverNow());
export const toServerTime = (deviceMs) => deviceMs + offset;
export const isoAt = (ms = serverNow()) => new Date(ms).toISOString();
