<template>
  <div class="screen">
    <div class="flex justify-center pt-6">
      <span class="w-24 h-24 rounded-full bg-primary-soft flex items-center justify-center"><MapPin :size="44" color="#1D4ED8" stroke-width="2" /></span>
    </div>
    <h1 class="h1 text-center text-[26px]">«{{ orgName }}» получает вашу геолокацию только во время смены</h1>
    <ul class="list-none m-0 p-0 flex flex-col gap-4">
      <li class="flex gap-3.5"><span class="ic"><Play :size="20" /></span><span class="leading-[1.45]"><b>Вы сами начинаете и завершаете смену.</b> <span class="text-muted">Вне смены приложение ничего не передаёт.</span></span></li>
      <li class="flex gap-3.5"><span class="ic"><Clock :size="20" /></span><span class="leading-[1.45]"><b>Точка раз в {{ interval }} секунд.</b> <span class="text-muted">Без сети точки копятся на телефоне и отправляются позже.</span></span></li>
      <li class="flex gap-3.5"><span class="ic"><Eye :size="20" /></span><span class="leading-[1.45]"><b>Всегда видно, что идёт передача.</b> <span class="text-muted">Пока смена открыта, на экране и в уведомлениях есть индикатор.</span></span></li>
      <li class="flex gap-3.5"><span class="ic"><CalendarClock :size="20" /></span><span class="leading-[1.45]"><b>Путь хранится {{ days }} {{ daysWord }}</b> <span class="text-muted">и затем удаляется.</span></span></li>
    </ul>
    <p class="m-0 text-muted text-sm leading-normal">Окно показывается перед каждой сменой. Доступ к геолокации «Всегда» нужен, чтобы путь записывался при выключенном экране.</p>
    <div v-if="error" role="alert" class="alert" :class="error.tone === 'error' ? 'alert-error' : 'alert-warn'"><b>{{ error.title }}</b><span>{{ error.text }}</span></div>
    <div class="mt-auto flex flex-col gap-2.5">
      <button v-if="error?.settings" type="button" class="btn btn-primary btn-lg" @click="openLocationSettings">Открыть настройки</button>
      <BusyButton v-else :busy="busy" busy-label="Определяем место…" @click="agree">Согласен</BusyButton>
      <button type="button" class="btn" :disabled="busy" @click="router.replace('/')">Отмена</button>
    </div>
  </div>
</template>

<script setup>
// Согласие на геолокацию — перед каждым началом смены (docs/decisions.md, п. 8).
// После регистрации по приглашению (?intro=1) — тот же экран, он только
// запрашивает разрешение и ведёт на главный.
import { ref, computed } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { MapPin, Play, Clock, Eye, CalendarClock } from 'lucide-vue-next';
import BusyButton from '../components/BusyButton.vue';
import { useSession } from '../stores/session.js';
import { useShift } from '../stores/shift.js';
import { currentPosition, openLocationSettings } from '../lib/tracker.js';
import { plural } from '../lib/format.js';
import { askNotifications } from '../lib/notify.js';

const router = useRouter();
const route = useRoute();
const session = useSession();
const sh = useShift();
const busy = ref(false);
const error = ref(null);

const orgName = computed(() => sh.shift?.orgName || session.org?.name || 'Компания');
const interval = computed(() => sh.shift?.tracking?.intervalSec || 15);
const days = computed(() => sh.shift?.org?.trackRetentionDays || 90);
const daysWord = computed(() => plural(days.value, 'день', 'дня', 'дней'));

async function agree() {
  busy.value = true;
  error.value = null;
  try {
    // Сначала геолокация, потом уведомления, и только потом начало смены:
    // Android показывает один запрос разрешения за раз (второй одновременный
    // сразу считается отказом), а уведомление фоновой службы, запущенной до
    // разрешения на уведомления, так и не появится в шторке.
    await currentPosition().catch((e) => { if (!route.query.intro) throw e; });
    await askNotifications().catch(() => {});
    if (route.query.intro) return router.replace('/');
    await sh.start();
    router.replace('/');
  } catch (e) {
    if (e?.code === 'off') {
      sh.gps = 'off';
      error.value = { tone: 'error', title: 'Геолокация выключена', text: 'Без неё смену не начать. Включите геолокацию для Geoxer в настройках телефона.', settings: true };
    } else if (e?.code === 'weak') {
      error.value = { tone: 'warn', title: 'Не удаётся определить место', text: 'Выйдите на улицу или подождите немного и нажмите «Согласен» ещё раз.' };
    } else {
      error.value = { tone: 'error', title: 'Смену не удалось начать', text: e?.message || 'Попробуйте ещё раз.' };
    }
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.ic { width: 40px; height: 40px; border-radius: 12px; background: var(--color-primary-soft); color: var(--color-primary); display: flex; align-items: center; justify-content: center; flex: none; }
</style>
