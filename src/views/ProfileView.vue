<template>
  <div class="screen">
    <TopBar title="Мой профиль" @back="router.back()" />

    <div class="flex flex-col items-center gap-2.5 pt-2">
      <button type="button" class="relative p-0 border-0 bg-transparent rounded-full" aria-label="Изменить фото" @click="photoOpen = true">
        <Avatar :user="session.user" :size="104" />
        <span class="absolute right-0 bottom-0 w-9 h-9 rounded-full bg-white border border-line flex items-center justify-center shadow-chip">
          <LoaderCircle v-if="photoBusy" :size="18" class="spin" /><Camera v-else :size="18" />
        </span>
      </button>
      <span class="text-sm font-medium" :class="photoNote.cls">{{ photoNote.text }}</span>
    </div>

    <div class="group">
      <button type="button" class="row w-full border-0 bg-white text-left font-[inherit] text-ink" @click="openName">
        <span class="flex-1 flex flex-col"><span class="text-[13px] text-muted">Имя</span><span class="font-semibold">{{ session.user?.name }}</span></span>
        <span class="text-primary font-semibold text-sm">Изменить</span>
      </button>
      <div class="row"><span class="flex-1 flex flex-col"><span class="text-[13px] text-muted">Email для входа</span><span class="font-semibold">{{ session.user?.email }}</span></span><Lock :size="16" class="text-quiet" /></div>
      <button type="button" class="row w-full border-0 bg-white text-left font-[inherit] text-ink" @click="openPass">
        <span class="flex-1 font-semibold">Сменить пароль</span><ChevronRight :size="20" class="text-quiet" />
      </button>
    </div>
    <p class="m-0 text-muted text-sm leading-normal">Имя, фото и пароль общие для всех ваших организаций на сервере {{ session.serverHost }}. Их видят операторы на карте и в списке сотрудников. Email изменить нельзя.</p>

    <!-- Имя -->
    <Sheet :open="nameOpen" label="Ваше имя" :busy="nameBusy" @close="nameOpen = false">
      <template #head><h2 class="h2">Ваше имя</h2></template>
      <div class="field">
        <label for="acc-name">Имя и фамилия</label>
        <input id="acc-name" v-model="name" class="input" :class="{ invalid: nameBad }" autocomplete="name" :disabled="nameBusy" :aria-invalid="nameBad" />
        <span v-if="nameBad" class="hint err">Введите имя, его видят операторы.</span>
      </div>
      <div v-if="nameErr" role="alert" class="alert" :class="nameErr.tone === 'neutral' ? 'alert-neutral' : 'alert-error'"><b>{{ nameErr.title }}</b><span>{{ nameErr.text }}</span></div>
      <template #foot>
        <BusyButton :busy="nameBusy" busy-label="Сохраняем…" :disabled="nameBad" @click="saveName">Сохранить</BusyButton>
        <button type="button" class="btn" :disabled="nameBusy" @click="nameOpen = false">Отмена</button>
      </template>
    </Sheet>

    <!-- Фото -->
    <Sheet :open="photoOpen" label="Фото профиля" @close="photoOpen = false">
      <template #head><h2 class="h2">Фото профиля</h2></template>
      <button type="button" class="btn" @click="choose('camera')"><Camera :size="20" />Сделать фото</button>
      <button type="button" class="btn" @click="choose('gallery')"><Images :size="20" />Выбрать из галереи</button>
      <button v-if="session.user?.photo" type="button" class="btn text-danger" @click="removePhoto"><Trash2 :size="20" />Удалить фото</button>
      <p class="m-0 text-muted text-sm">Фото обрежется по кругу. Без фото показываются инициалы.</p>
      <template #foot><button type="button" class="btn" @click="photoOpen = false">Отмена</button></template>
    </Sheet>

    <!-- Пароль -->
    <Sheet :open="passOpen" label="Смена пароля" :busy="passBusy" @close="passOpen = false">
      <template #head><h2 class="h2">Смена пароля</h2></template>
      <div class="field">
        <label for="acc-cur">Текущий пароль</label>
        <PasswordInput id="acc-cur" v-model="cur" :invalid="curErr" autocomplete="current-password" :disabled="passBusy" />
        <span v-if="curErr" class="hint err">Неверный текущий пароль.</span>
        <button type="button" class="btn-link self-start text-sm" @click="toReset">Не помню пароль</button>
      </div>
      <div class="field">
        <label for="acc-new">Новый пароль</label>
        <PasswordInput id="acc-new" v-model="pw" :invalid="pwTouched && pw.length < 8" autocomplete="new-password" :disabled="passBusy" />
        <span class="hint" :class="pw.length >= 8 ? 'ok' : pwTouched ? 'err' : ''">Не короче 8 символов.</span>
      </div>
      <div class="field">
        <label for="acc-rep">Повторите новый пароль</label>
        <PasswordInput id="acc-rep" v-model="rep" :invalid="repBad" autocomplete="new-password" :disabled="passBusy" />
        <span v-if="repBad" class="hint err">Пароли не совпадают.</span>
      </div>
      <p class="m-0 text-muted text-sm leading-normal">Пароль общий для всех организаций на сервере. После смены вход на других устройствах, в том числе в веб-панели, завершится.</p>
      <div v-if="passMsg" role="alert" class="alert" :class="'alert-' + passMsg.tone"><b>{{ passMsg.title }}</b><span>{{ passMsg.text }}</span></div>
      <template #foot>
        <BusyButton :busy="passBusy" busy-label="Меняем…" :disabled="!cur || pw.length < 8 || pw !== rep" @click="savePass">Сменить пароль</BusyButton>
        <button type="button" class="btn" :disabled="passBusy" @click="passOpen = false">Отмена</button>
      </template>
    </Sheet>
  </div>
</template>

<script setup>
// «Мой профиль»: фото (сделать, из галереи, удалить; без фото — инициалы),
// имя, email только для чтения, смена пароля (docs/design.md).
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { Camera, Images, Trash2, Lock, ChevronRight, LoaderCircle } from 'lucide-vue-next';
import TopBar from '../components/TopBar.vue';
import Avatar from '../components/Avatar.vue';
import Sheet from '../components/Sheet.vue';
import BusyButton from '../components/BusyButton.vue';
import PasswordInput from '../components/PasswordInput.vue';
import { useSession } from '../stores/session.js';
import { api } from '../lib/api.js';
import { pickPhoto } from '../lib/photo.js';

const router = useRouter();
const session = useSession();

const photoOpen = ref(false);
const photoBusy = ref(false);
const photoState = ref('');
const photoNote = computed(() => {
  if (photoBusy.value) return { text: 'Загружаем фото…', cls: 'text-muted' };
  if (photoState.value === 'ok') return { text: 'Фото обновлено', cls: 'text-ok' };
  if (photoState.value === 'offline') return { text: 'Нет сети — фото не сохранено', cls: 'text-danger' };
  if (photoState.value === 'error') return { text: 'Не удалось сохранить фото', cls: 'text-danger' };
  return { text: session.user?.photo ? 'Нажмите на фото, чтобы поменять' : 'Добавьте фото, чтобы вас узнавали', cls: 'text-muted' };
});

async function savePhoto(photo) {
  photoBusy.value = true;
  photoState.value = '';
  try {
    const u = await api.me.update({ photo });
    await session.setUser(u);
    photoState.value = photo ? 'ok' : '';
  } catch (e) {
    photoState.value = e.isNetwork ? 'offline' : 'error';
  } finally {
    photoBusy.value = false;
  }
}

async function choose(source) {
  photoOpen.value = false;
  try {
    const p = await pickPhoto(source, { maxSide: 512, square: true });
    if (p) await savePhoto(p);
  } catch {
    photoState.value = 'error';
  }
}

function removePhoto() {
  photoOpen.value = false;
  savePhoto(null);
}

// Имя
const nameOpen = ref(false);
const name = ref('');
const nameBusy = ref(false);
const nameErr = ref(null);
const nameBad = computed(() => name.value.trim().length < 2);
function openName() {
  name.value = session.user?.name || '';
  nameErr.value = null;
  nameOpen.value = true;
}
async function saveName() {
  nameBusy.value = true;
  nameErr.value = null;
  try {
    const u = await api.me.update({ name: name.value.trim() });
    await session.setUser(u);
    nameOpen.value = false;
  } catch (e) {
    nameErr.value = e.isNetwork
      ? { tone: 'neutral', title: 'Нет интернета', text: 'Имя не сохранено. Подключитесь к сети и нажмите «Сохранить» ещё раз.' }
      : { tone: 'error', title: 'Не сохранено', text: e.message };
  } finally {
    nameBusy.value = false;
  }
}

// Пароль
const passOpen = ref(false);
const passBusy = ref(false);
const cur = ref('');
const pw = ref('');
const rep = ref('');
const curErr = ref(false);
const pwTouched = computed(() => pw.value.length > 0);
const repBad = computed(() => rep.value.length > 0 && rep.value !== pw.value);
const passMsg = ref(null);
function openPass() {
  cur.value = pw.value = rep.value = '';
  curErr.value = false;
  passMsg.value = null;
  passOpen.value = true;
}
async function savePass() {
  passBusy.value = true;
  passMsg.value = null;
  curErr.value = false;
  try {
    await api.me.changePassword(cur.value, pw.value);
    passOpen.value = false;
    photoState.value = '';
  } catch (e) {
    if (e.code === 'wrong_password') curErr.value = true;
    else passMsg.value = e.isNetwork ? { tone: 'neutral', title: 'Нет интернета', text: 'Пароль не изменён. Подключитесь к сети и попробуйте снова.' } : { tone: 'error', title: 'Не удалось', text: e.message };
  } finally {
    passBusy.value = false;
  }
}
function toReset() {
  passOpen.value = false;
  router.push({ path: '/reset', query: { email: session.user?.email } });
}
</script>
