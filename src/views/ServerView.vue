<template>
  <form class="screen" novalidate @submit.prevent="next">
    <Steps :step="1" />
    <div class="flex flex-col gap-3 pt-4">
      <GxLogo :size="40" />
      <h1 class="h1">Подключение к серверу</h1>
      <p class="lead">Адрес сервера есть в письме-приглашении от компании. Его можно не вводить, если открыть приложение по кнопке из письма.</p>
    </div>
    <div class="field">
      <label for="server">Адрес сервера</label>
      <input id="server" v-model="address" class="input" :class="{ invalid: msg?.tone === 'error' }" placeholder="например, geo.company.ru" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="url" :disabled="busy" :aria-invalid="msg?.tone === 'error'" />
    </div>
    <div v-if="msg" role="alert" class="alert" :class="'alert-' + msg.tone"><b>{{ msg.title }}</b><span>{{ msg.text }}</span></div>
    <button v-if="!msg && !busy" type="button" class="btn-link self-start" @click="address = PUBLIC_SERVER">Использовать публичный сервер Geoxer</button>
    <div class="mt-auto flex flex-col gap-2.5">
      <BusyButton type="submit" :busy="busy" busy-label="Проверяем сервер…" :disabled="!address.trim()">Далее</BusyButton>
    </div>
  </form>
</template>

<script setup>
// Шаг 1 из 3: адрес сервера Geoxer компании. Проверяем, что по нему отвечает
// именно Geoxer (GET /api/server), без схемы — сначала https, потом http.
import { ref, onMounted, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { Network } from '@capacitor/network';
import Steps from '../components/Steps.vue';
import GxLogo from '../components/GxLogo.vue';
import BusyButton from '../components/BusyButton.vue';
import { probeServer, normalizeServer, displayServer } from '../lib/api.js';
import { useSession } from '../stores/session.js';

// Адрес публичного сервера Geoxer из сборки (VITE_PUBLIC_SERVER, обязателен — см. vite.config.js).
const PUBLIC_SERVER = import.meta.env.VITE_PUBLIC_SERVER;
const router = useRouter();
const route = useRoute();
const session = useSession();
const address = ref('');
const busy = ref(false);
const msg = ref(null);

onMounted(() => {
  address.value = route.query.address || displayServer(session.server?.url) || '';
  if (route.query.address) next();
});
// Ссылка geoxer://connect, открытая, когда этот экран уже показан.
watch(() => route.query.address, (a) => {
  if (!a) return;
  address.value = a;
  next();
});

async function next() {
  msg.value = null;
  if (!normalizeServer(address.value)) {
    msg.value = { tone: 'error', title: 'Это не похоже на адрес', text: 'Адрес пишется без пробелов и запятых, например geo.company.ru или 10.0.0.5:8080.' };
    return;
  }
  const net = await Network.getStatus().catch(() => ({ connected: true }));
  if (!net.connected) {
    msg.value = { tone: 'neutral', title: 'Нет подключения к интернету', text: 'Включите мобильные данные или Wi-Fi и нажмите «Далее» ещё раз.' };
    return;
  }
  busy.value = true;
  try {
    const { url, info } = await probeServer(address.value);
    if (session.server?.url && session.server.url !== url && session.signedIn) await session.logout();
    await session.setServerInfo(url, info);
    router.push(route.query.then || '/login');
  } catch (e) {
    msg.value = e.code === 'not_geoxer'
      ? { tone: 'error', title: 'По этому адресу нет сервера Geoxer', text: 'Сайт открылся, но это не сервер Geoxer. Уточните точный адрес у компании.' }
      : { tone: 'error', title: 'Сервер не отвечает', text: 'Проверьте адрес. Возможно, сервер компании выключен или работает только во внутренней сети. Нажмите «Далее», чтобы попробовать снова.' };
  } finally {
    busy.value = false;
  }
}
</script>
