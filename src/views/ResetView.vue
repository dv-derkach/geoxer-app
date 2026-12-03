<template>
  <form class="screen" novalidate @submit.prevent="send">
    <TopBar @back="router.back()"><Steps :step="sent ? 2 : 1" :total="2" /></TopBar>
    <template v-if="!sent">
      <div class="flex flex-col gap-2">
        <h1 class="h1">Сброс пароля</h1>
        <p class="lead">Пришлём ссылку для нового пароля на почту, привязанную к вашей учётной записи на сервере {{ session.serverHost }}.</p>
      </div>
      <div class="field">
        <label for="reset-email">Почта</label>
        <input id="reset-email" v-model="email" class="input" :class="{ invalid: emailBad }" type="email" inputmode="email" autocapitalize="off" placeholder="name@company.ru" :disabled="busy" @blur="touched = true" />
        <span v-if="emailBad" class="hint err">Проверьте email: в адресе нет «@».</span>
      </div>
    </template>
    <template v-else>
      <div class="flex flex-col gap-3 pt-6">
        <span class="w-20 h-20 rounded-full bg-primary-soft flex items-center justify-center"><MailCheck :size="36" color="#1D4ED8" /></span>
        <h1 class="h1">Проверьте почту</h1>
        <p class="lead">Если такой адрес есть на сервере, мы отправили на {{ email }} письмо со ссылкой. Ссылка откроет в браузере страницу, где можно задать новый пароль. Потом вернитесь сюда и войдите.</p>
        <p class="m-0 text-muted text-sm">Ссылка действует 1 час. Не пришло? Проверьте «Спам».</p>
      </div>
    </template>
    <div v-if="msg" role="alert" class="alert" :class="'alert-' + msg.tone"><b>{{ msg.title }}</b><span>{{ msg.text }}</span></div>
    <div class="mt-auto flex flex-col gap-2.5">
      <template v-if="!sent">
        <BusyButton type="submit" :busy="busy" busy-label="Отправляем…" :disabled="!email.includes('@')">Отправить ссылку</BusyButton>
      </template>
      <template v-else>
        <button type="button" class="btn btn-primary btn-lg" @click="router.replace({ path: '/login', query: { email } })">Вернуться ко входу</button>
        <button type="button" class="btn" :disabled="wait > 0 || busy" @click="send">{{ wait > 0 ? `Отправить ещё раз через 0:${String(wait).padStart(2, '0')}` : 'Отправить ещё раз' }}</button>
      </template>
    </div>
  </form>
</template>

<script setup>
// Сброс пароля в приложении — только «email» → «проверьте почту»; новый пароль
// задаётся на веб-странице по ссылке из письма (docs/decisions.md, п. 4).
import { ref, computed, onBeforeUnmount } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { MailCheck } from 'lucide-vue-next';
import TopBar from '../components/TopBar.vue';
import Steps from '../components/Steps.vue';
import BusyButton from '../components/BusyButton.vue';
import { api } from '../lib/api.js';
import { useSession } from '../stores/session.js';

const router = useRouter();
const route = useRoute();
const session = useSession();
const email = ref(route.query.email || session.user?.email || '');
const busy = ref(false);
const sent = ref(false);
const touched = ref(false);
const msg = ref(null);
const wait = ref(0);
let timer = null;
onBeforeUnmount(() => clearInterval(timer));

const emailBad = computed(() => touched.value && email.value.trim() !== '' && !email.value.includes('@'));

async function send() {
  touched.value = true;
  if (!email.value.includes('@')) return;
  busy.value = true;
  msg.value = null;
  try {
    const r = await api.auth.requestReset(email.value.trim());
    sent.value = true;
    wait.value = r?.resendAfterSec || 45;
    clearInterval(timer);
    timer = setInterval(() => { if (--wait.value <= 0) clearInterval(timer); }, 1000);
  } catch (e) {
    msg.value = e.isNetwork
      ? { tone: 'neutral', title: 'Нет подключения к интернету', text: 'Чтобы отправить письмо, нужна сеть. Подключитесь и попробуйте снова.' }
      : { tone: 'error', title: 'Не удалось отправить', text: e.message };
  } finally {
    busy.value = false;
  }
}
</script>
