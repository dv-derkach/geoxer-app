// Уведомления на телефоне: «Маршрут обновлён» (когда приложение свёрнуто)
// и напоминание завершить смену после планового конца.
import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './platform.js';
import { getPref } from './prefs.js';

let nextId = 1000;

export async function notificationsAllowed() {
  if (!isNative) return 'Notification' in window ? Notification.permission === 'granted' : false;
  const p = await LocalNotifications.checkPermissions();
  return p.display === 'granted';
}

export async function askNotifications() {
  if (!isNative) {
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    return notificationsAllowed();
  }
  const p = await LocalNotifications.requestPermissions();
  return p.display === 'granted';
}

export async function notify(title, body, { id, at } = {}) {
  if ((await getPref('notify:route', true)) === false && id !== 1) return;
  try {
    if (!isNative) {
      if (!at && 'Notification' in window && Notification.permission === 'granted') new Notification(title, { body });
      return;
    }
    if (!(await notificationsAllowed())) return;
    await LocalNotifications.schedule({
      notifications: [{ id: id ?? nextId++, title, body, schedule: at ? { at: new Date(at), allowWhileIdle: true } : undefined }]
    });
  } catch {
    /* уведомление не обязательно */
  }
}

export async function cancelNotification(id) {
  if (isNative) await LocalNotifications.cancel({ notifications: [{ id }] }).catch(() => {});
}
