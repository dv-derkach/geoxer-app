import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

// Приложение — статическая сборка в dist/, её Capacitor кладёт в iOS и Android.
// Адрес сервера Geoxer вводит сам сотрудник (или приходит из диплинка geoxer://),
// поэтому прокси для /api нет: запросы идут на этот адрес напрямую (CORS).
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: Number(process.env.PORT || 5174),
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
});
