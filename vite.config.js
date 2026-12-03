import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

// Приложение — статическая сборка в dist/, её Capacitor кладёт в iOS и Android.
// Адрес сервера Geoxer вводит сам сотрудник (или приходит из диплинка geoxer://),
// поэтому прокси для /api нет: запросы идут на этот адрес напрямую (CORS).
//
// Настройки — в geoxer-app/.env (образец — .env.example), значений по умолчанию нет:
//   VITE_PUBLIC_SERVER — адрес публичного сервера Geoxer для кнопки на экране «Сервер»
//                        (попадает в сборку, нужен и для npm run build);
//   GEOXER_DEV_PORT    — порт сервера разработки (npm run dev).
function required(env, keys) {
  const missing = keys.filter((k) => !String(env[k] ?? '').trim());
  if (missing.length) {
    throw new Error(`Не заданы переменные ${missing.join(', ')} в geoxer-app/.env (образец — geoxer-app/.env.example)`);
  }
  return Object.fromEntries(keys.map((k) => [k, String(env[k]).trim()]));
}

export default defineConfig(({ command, mode }) => {
  const all = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const env = required(all, command === 'serve' ? ['VITE_PUBLIC_SERVER', 'GEOXER_DEV_PORT'] : ['VITE_PUBLIC_SERVER']);
  if (!/^https?:\/\/[^/]+$/.test(env.VITE_PUBLIC_SERVER)) {
    throw new Error(`VITE_PUBLIC_SERVER: ожидается адрес вида https://geoxer.ru без пути, а не «${env.VITE_PUBLIC_SERVER}»`);
  }
  const port = Number(env.GEOXER_DEV_PORT);
  if (command === 'serve' && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error(`GEOXER_DEV_PORT: ожидается номер порта, а не «${env.GEOXER_DEV_PORT}»`);
  }
  return {
    plugins: [vue(), tailwindcss()],
    server: {
      port,
      strictPort: true,
      host: true
    },
    build: {
      chunkSizeWarningLimit: 1500,
      // Воркер MapLibre — модуль .mjs. Встроенный сервер Capacitor на iOS отдаёт
      // .mjs не как JavaScript, поэтому в сборке у него расширение .js.
      rollupOptions: {
        output: {
          assetFileNames: (info) => ((info.names?.[0] || info.name || '').endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]')
        }
      },
      target: ['es2022', 'safari15', 'chrome100']
    }
  };
});
