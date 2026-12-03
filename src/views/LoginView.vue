<template>
  <form class="screen" novalidate @submit.prevent="submit">
    <TopBar :back="true" @back="router.replace('/server')"><Steps :step="2" /></TopBar>
    <div class="flex items-center gap-3 px-3.5 py-3 rounded-xl bg-soft">
      <Server :size="20" class="text-muted flex-none" />
      <span class="flex-1 flex flex-col min-w-0"><span class="text-xs text-muted">Сервер</span><span class="font-semibold truncate">{{ session.serverHost }}</span></span>
      <RouterLink to="/server" class="btn-link text-sm">Сменить</RouterLink>
    </div>
    <h1 class="h1">Вход</h1>
    <div class="field">
      <label for="email">Почта</label>
      <input id="email" v-model="email" class="input" :class="{ invalid: emailBad || wrong }" type="email" inputmode="email" autocomplete="username" autocapitalize="off" placeholder="name@company.ru" :disabled="busy" :aria-invalid="emailBad" @blur="touched = true" />
      <span v-if="emailBad" class="hint err">Проверьте email: в адресе нет «@».</span>
    </div>
    <div class="field">
      <label for="password">Пароль</label>
      <PasswordInput id="password" v-model="password" :invalid="wrong" autocomplete="current-password" :disabled="busy" />
    </div>
    <div v-if="msg" role="alert" class="alert" :class="'alert-' + msg.tone"><b>{{ msg.title }}</b><span>{{ msg.text }}</span></div>
    <RouterLink :to="{ path: '/reset', query: { email } }" class="btn-link self-start">Забыли пароль?</RouterLink>
    <div class="mt-auto flex flex-col gap-3">
      <BusyButton type="submit" :busy="busy" busy-label="Входим…" :disabled="!canSubmit">{{ lockLeft > 0 ? `Войти через ${lockText}` : 'Войти' }}</BusyButton>
      <p class="m-0 text-center text-muted text-sm leading-normal">Нет учётной записи? Попросите оператора компании прислать приглашение на почту.</p>
    </div>
  </form>
</template>

<script setup>
// Шаг 2 из 3: вход по email и паролю (тот же POST /api/auth/login, что у панели, с client: "app").
import { ref, computed, onBeforeUnmount } from 'vue';
import { useRouter, useRoute, RouterLink } from 'vue-router';
import { Server } from 'lucide-vue-next';
import Steps from '../components/Steps.vue';
import TopBar from '../components/TopBar.vue';
import BusyButton from '../components/BusyButton.vue';
import PasswordInput from '../components/PasswordInput.vue';
import { useSession } from '../stores/session.js';
import { useShift } from '../stores/shift.js';
import { plural } from '../lib/format.js';

const router = useRouter();
const route = useRoute();
const session = useSession();
const sh = useShift();
const email = ref(route.query.email || session.user?.email || '');
const password = ref('');
const busy = ref(false);
const msg = ref(null);
const wrong = ref(false);
const touched = ref(false);
const lockUntil = ref(0);
const nowMs = ref(Date.now());
const timer = setInterval(() => { nowMs.value = Date.now(); }, 1000);
onBeforeUnmount(() => clearInterval(timer));

if (session.expired) msg.value = { tone: 'warn', title: 'Войдите заново', text: 'Сессия на этом телефоне завершилась, например после смены пароля.' };

const emailBad = computed(() => touched.value && email.value.trim() !== '' && !email.value.includes('@'));
const lockLeft = computed(() => Math.max(0, Math.ceil((lockUntil.value - nowMs.value) / 1000)));
const lockText = computed(() => `${Math.floor(lockLeft.value / 60)}:${String(lockLeft.value % 60).padStart(2, '0')}`);
const canSubmit = computed(() => email.value.includes('@') && password.value && lockLeft.value === 0);

async function submit() {
  touched.value = true;
  if (!canSubmit.value) return;
  busy.value = true;
  msg.value = null;
  wrong.value = false;
  try {
    await session.login(email.value, password.value);
    sh.reset();
    router.replace(session.orgId ? '/' : '/orgs');
  } catch (e) {
    if (e.isNetwork) msg.value = { tone: 'neutral', title: 'Нет подключения к серверу', text: 'Для первого входа нужна сеть. Позже приложение будет работать и без неё.' };
    else if (e.code === 'locked') {
      lockUntil.value = Date.now() + (e.details.retryAfterSec || 300) * 1000;
      msg.value = { tone: 'warn', title: 'Слишком много попыток', text: 'Вход временно заблокирован на 5 минут. Если забыли пароль, сбросьте его по email.' };
    } else if (e.code === 'invalid_credentials') {
      wrong.value = true;
      const n = e.details.attemptsLeft;
      msg.value = { tone: 'error', title: 'Неверный email или пароль', text: 'Проверьте раскладку и Caps Lock.' + (n != null ? ` Осталось ${n} ${plural(n, 'попытка', 'попытки', 'попыток')} до временной блокировки.` : '') };
    } else msg.value = { tone: 'error', title: 'Не удалось войти', text: e.message };
  } finally {
    busy.value = false;
  }
}
</script>
