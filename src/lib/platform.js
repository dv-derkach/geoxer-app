// Где запущено приложение: телефон (Capacitor, iOS/Android) или обычный браузер
// (разработка: npm run dev). В браузере нативные плагины заменяются веб-аналогами.
import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'
export const APP_VERSION = '0.1';
