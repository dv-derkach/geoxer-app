<template>
  <div class="screen">
    <TopBar :back="false">
      <span class="font-semibold text-muted">Приглашение</span>
      <template #right><button type="button" class="icon-btn" aria-label="Закрыть" @click="close"><X :size="22" /></button></template>
    </TopBar>

    <div v-if="state === 'loading'" class="flex flex-col items-center gap-3 py-16 text-muted"><LoaderCircle :size="32" class="spin" color="#1D4ED8" />Открываем приглашение…</div>

    <template v-else-if="state === 'form'">
      <div class="flex items-center gap-3 p-3.5 rounded-2xl bg-soft">
        <OrgMark :org="inv.org" :size="48" />
        <span class="flex-1 flex flex-col min-w-0">
          <span class="font-semibold">{{ inv.org.name }}</span>
          <span class="text-muted text-[13px]">{{ host }}<template v-if="inv.inviter"> · пригласил(а) {{ inv.inviter }}</template></span>
        </span>
        <span class="px-2.5 py-1 rounded-lg bg-primary-100 text-primary-ink text-[13px] font-semibold">{{ ROLE_LABEL[inv.role] }}</span>
      </div>

      <div class="flex flex-col gap-2">
        <h1 class="h1">{{ inv.accountExists ? 'Присоединиться' : 'Регистрация' }}</h1>
        <p class="lead">{{ inv.accountExists ? 'У вас уже есть учётная запись на этом сервере: имя, фото и пароль остаются прежними.' : 'Учётная запись одна для всех организаций на этом сервере.' }}</p>
      </div>

      <div class="field">
        <label for="mj-email">Почта</label>
        <input id="mj-email" :value="inv.email" class="input" type="email" disabled />
        <span class="hint flex items-center gap-1.5"><Lock :size="14" />Из приглашения. Это ваш логин.</span>
      </div>
      <template v-if="!inv.accountExists">
        <div class="field">
          <label for="mj-name">Имя и фамилия</label>
          <input id="mj-name" v-model="name" class="input" :class="{ invalid: nameBad }" placeholder="Например, Ольга Миронова" autocomplete="name" :disabled="busy" @blur="nameTouched = true" />
          <span class="hint" :class="{ err: nameBad }">{{ nameBad ? 'Введите имя, его увидят операторы.' : 'Его увидят операторы на карте. Потом можно поменять в профиле.' }}</span>
        </div>
        <div class="field">
          <label for="mj-pw">Придумайте пароль</label>
          <PasswordInput id="mj-pw" v-model="password" :invalid="pwTouched && !pwOk" autocomplete="new-password" :disabled="busy" />
          <span class="hint" :class="pwOk ? 'ok' : pwTouched ? 'err' : ''">Не короче 8 символов</span>
        </div>
      </template>

      <div v-if="msg" role="alert" class="alert" :class="'alert-' + msg.tone"><b>{{ msg.title }}</b><span>{{ msg.text }}</span></div>

      <div class="mt-auto flex flex-col gap-3">
        <BusyButton :busy="busy" :busy-label="inv.accountExists ? 'Присоединяем…' : 'Создаём учётную запись…'" :disabled="!canSubmit" @click="submit">
          {{ inv.accountExists ? 'Присоединиться' : 'Создать учётную запись' }}
        </BusyButton>
        <p class="m-0 text-center text-muted text-sm">После регистрации вы сразу войдёте в «{{ inv.org.name }}».</p>
      </div>
    </template>

    <template v-else>
      <div class="flex flex-col items-center text-center gap-3 pt-10">
        <span class="w-20 h-20 rounded-full bg-warn-soft flex items-center justify-center"><Clock :size="36" color="#C2410C" /></span>
        <h1 class="h1">{{ bad.title }}</h1>
        <p class="lead">{{ bad.text }}</p>
      </div>
      <div class="mt-auto flex flex-col gap-2.5">
        <button v-if="state === 'offline'" type="button" class="btn btn-primary btn-lg" @click="load">Попробовать снова</button>
        <button type="button" class="btn" :class="{ 'btn-primary btn-lg': state !== 'offline' }" @click="toLogin">Перейти ко входу</button>
      </div>
    </template>

    <Sheet :open="switchOpen" label="Сменить учётную запись?" @close="close">
      <template #head><h2 class="h2">Сменить учётную запись?</h2></template>
      <p class="m-0 text-ink-2 leading-normal">На телефоне выполнен вход как {{ session.user?.email }}. Приглашение пришло на {{ inv?.email }}. Чтобы {{ inv?.accountExists ? 'присоединиться' : 'зарегистрироваться' }}, нужно выйти из текущей учётной записи.</p>
      <div v-if="shiftActive" class="alert alert-warn"><span>Сейчас идёт смена. Сначала завершите её.</span></div>
      <template #foot>
        <button type="button" class="btn btn-primary btn-lg" :disabled="shiftActive" @click="switchAccount">Выйти и продолжить</button>
        <button type="button" class="btn" @click="close">Отмена</button>
      </template>
    </Sheet>
  </div>
</template>

<script setup>
// Регистрация по приглашению: открывается из письма кнопкой «Продолжить
// в приложении» (geoxer://join?server=…&token=…). Email из приглашения
// заблокирован; после регистрации — сразу вход в организацию.
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { X, Lock, Clock, LoaderCircle } from 'lucide-vue-next';
import TopBar from '../components/TopBar.vue';
import OrgMark from '../components/OrgMark.vue';
import BusyButton from '../components/BusyButton.vue';
import PasswordInput from '../components/PasswordInput.vue';
import Sheet from '../components/Sheet.vue';
import { api, probeServer, displayServer } from '../lib/api.js';
import { useSession } from '../stores/session.js';
import { useShift } from '../stores/shift.js';
import { ROLE_LABEL } from '../lib/format.js';

const router = useRouter();
const route = useRoute();
const session = useSession();
const sh = useShift();

const state = ref('loading');
const inv = ref(null);
const serverUrl = ref('');
const serverInfo = ref(null);
const name = ref('');
const password = ref('');
const nameTouched = ref(false);
const pwTouched = ref(false);
const busy = ref(false);
const msg = ref(null);
const switchOpen = ref(false);

const host = computed(() => displayServer(serverUrl.value));
const nameBad = computed(() => nameTouched.value && name.value.trim().length < 2);
const pwOk = computed(() => password.value.length >= 8);
const canSubmit = computed(() => inv.value?.accountExists || (name.value.trim().length >= 2 && pwOk.value));
const shiftActive = computed(() => sh.shift?.status === 'active');

const bad = computed(() => ({
  expired: { title: 'Приглашение устарело', text: `Приглашение действует 7 дней. Попросите оператора${inv.value ? ` «${inv.value.org.name}»` : ''} отправить его ещё раз.` },
  revoked: { title: 'Приглашение больше не действует', text: 'Его уже приняли или отозвали. Если вы уже зарегистрировались, просто войдите с email и паролем.' },
  invalid: { title: 'Ссылка не открывается', text: 'Приглашение не найдено на сервере. Проверьте, что открыли ссылку из последнего письма.' },
  offline: { title: 'Нет подключения к серверу', text: 'Учётная запись не создана. Подключитесь к сети и попробуйте ещё раз, приглашение ещё действует.' }
}[state.value] || { title: '', text: '' }));

onMounted(load);
// Открыли другую ссылку-приглашение, пока этот экран уже показан.
watch(() => route.query.token, (t, old) => { if (t && t !== old) load(); });

async function load() {
  state.value = 'loading';
  try {
    const probe = await probeServer(route.query.server || '');
    serverUrl.value = probe.url;
    serverInfo.value = probe.info;
    inv.value = await api.invitations.get(route.query.token, probe.url);
    state.value = 'form';
    if (session.signedIn && (session.server?.url !== probe.url || session.user?.email !== inv.value.email)) switchOpen.value = true;
  } catch (e) {
    if (e.isNetwork) state.value = 'offline';
    else if (e.code === 'invite_expired') state.value = 'expired';
    else if (e.code === 'invite_revoked') state.value = 'revoked';
    else state.value = 'invalid';
  }
}

async function switchAccount() {
  await session.logout();
  sh.reset();
  switchOpen.value = false;
}

function close() {
  router.replace(session.signedIn ? '/' : '/server');
}

async function toLogin() {
  if (serverUrl.value) await session.setServerInfo(serverUrl.value, serverInfo.value);
  router.replace({ path: '/login', query: { email: inv.value?.email } });
}

async function submit() {
  nameTouched.value = true;
  pwTouched.value = true;
  if (!canSubmit.value) return;
  busy.value = true;
  msg.value = null;
  try {
    const body = inv.value.accountExists ? {} : { name: name.value.trim(), password: password.value };
    const r = await api.invitations.accept(route.query.token, body, serverUrl.value);
    await session.setServerInfo(serverUrl.value, serverInfo.value);
    if (!r.token) {
      // Роль панели — в приложении работать нечего, просто ведём ко входу.
      return router.replace({ path: '/login', query: { email: inv.value.email } });
    }
    await session.applyLogin({ token: r.token, user: { email: inv.value.email, name: name.value.trim() }, orgs: [] });
    await session.refresh();
    await session.chooseOrg(r.org.id);
    sh.reset();
    router.replace({ path: '/consent', query: { intro: 1 } });
  } catch (e) {
    if (e.isNetwork) msg.value = { tone: 'neutral', title: 'Нет подключения к интернету', text: 'Учётная запись не создана. Подключитесь к сети и нажмите кнопку ещё раз, приглашение ещё действует.' };
    else if (e.code === 'password_weak') msg.value = { tone: 'error', title: 'Слишком короткий пароль', text: 'Пароль — не короче 8 символов.' };
    else if (e.code === 'invite_expired' || e.code === 'invite_revoked') state.value = e.code === 'invite_expired' ? 'expired' : 'revoked';
    else msg.value = { tone: 'error', title: 'Не удалось', text: e.message };
  } finally {
    busy.value = false;
  }
}
</script>
