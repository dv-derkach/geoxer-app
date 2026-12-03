import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import App from './App.vue';
import { router } from './router.js';
import { useSession } from './stores/session.js';
import { isNative } from './lib/platform.js';
import './styles/main.css';

const app = createApp(App);
app.use(createPinia());

// Настройки читаем до роутера: охрана маршрутов смотрит на сервер и вход.
const session = useSession();
await session.init();

app.use(router);
app.mount('#app');

if (isNative) {
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  SplashScreen.hide().catch(() => {});
}
if (session.signedIn) session.refresh();

// Только в разработке: доступ к сторам из консоли браузера (проверка без телефона).
if (import.meta.env.DEV) {
  const { useShift } = await import('./stores/shift.js');
  const tracker = await import('./lib/tracker.js');
  window.__geoxer = { session, shift: useShift(), tracker, router };
}
