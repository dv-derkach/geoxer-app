<template>
  <RouterView v-if="session.loaded" />
</template>

<script setup>
import { onMounted, watch, computed } from 'vue';
import { StatusBar, Style } from '@capacitor/status-bar';
import { isNative } from './lib/platform.js';
import { RouterView, useRouter } from 'vue-router';
import { App as CapApp } from '@capacitor/app';
import { useSession } from './stores/session.js';
import { useShift } from './stores/shift.js';
import { onUnauthorized } from './lib/api.js';
import { handleBack } from './lib/back.js';

const session = useSession();
const sh = useShift();
const router = useRouter();

// Сессию завершили на сервере (сменили пароль, вышли везде) — заново ко входу.
// Неотправленные данные остаются в очереди и уйдут после входа.
onUnauthorized(() => {
  if (!session.signedIn) return;
  session.expired = true;
  session.token = null;
  router.replace('/login');
});

// Диплинки geoxer:// — только подключение к серверу и регистрация по приглашению
// (docs/decisions.md, п. 5). Приложение никогда не подключается молча: оно
// открывает экран, где человек сам нажимает кнопку.
function openLink(url) {
  let u;
  try { u = new URL(url); } catch { return; }
  if (u.protocol !== 'geoxer:') return;
  const action = u.host || u.pathname.replace(/^\/+/, '');
  const server = u.searchParams.get('server');
  if (!server) return;
  if (action === 'join' && u.searchParams.get('token')) router.push({ path: '/join', query: { server, token: u.searchParams.get('token') } });
  else if (action === 'connect' && !session.signedIn) router.push({ path: '/server', query: { address: server } });
}

// Во время смены сверху тёмная плашка «Идёт передача геолокации» — светлый текст строки состояния.
const darkTop = computed(() => router.currentRoute.value.name === 'home' && sh.shift?.status === 'active');
watch(darkTop, (d) => { if (isNative) StatusBar.setStyle({ style: d ? Style.Dark : Style.Light }).catch(() => {}); });

onMounted(() => {
  CapApp.addListener('appUrlOpen', ({ url }) => openLink(url)).catch(() => {});
  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (handleBack()) return;
    if (canGoBack && router.currentRoute.value.name !== 'home') router.back();
    else CapApp.minimizeApp();
  }).catch(() => {});
  CapApp.getLaunchUrl().then((r) => r?.url && openLink(r.url)).catch(() => {});
  sh.boot();
});
</script>
