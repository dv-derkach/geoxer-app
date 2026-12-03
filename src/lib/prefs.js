// Небольшие настройки (адрес сервера, токен, профиль, выбранная организация).
// На телефоне — Capacitor Preferences (UserDefaults / SharedPreferences), в браузере — localStorage.
import { Preferences } from '@capacitor/preferences';

export async function getPref(key, fallback = null) {
  const { value } = await Preferences.get({ key });
  if (value === null || value === undefined) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

export async function setPref(key, value) {
  if (value === null || value === undefined) return Preferences.remove({ key });
  return Preferences.set({ key, value: JSON.stringify(value) });
}

export const removePref = (key) => Preferences.remove({ key });
