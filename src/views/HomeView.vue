<template>
  <div class="fixed inset-0 overflow-hidden bg-map">
    <RouteMap
      ref="mapRef"
      :shift="sh.shift && ['ready', 'active'].includes(sh.shift.status) ? sh.shift : null"
      :stops="mapStops"
      :next-id="active ? sh.next?.orderId : null"
      :position="active ? sh.position : null"
      :gps="sh.gps"
      :padding="mapPadding"
      @select="openStop"
    />

    <!-- Смена идёт: постоянный индикатор передачи геолокации. -->
    <div v-if="active" role="status" class="absolute inset-x-0 top-0 z-10 flex items-center gap-2.5 px-5 pb-3 text-white font-semibold text-sm" :style="{ paddingTop: 'calc(var(--sat) + 12px)', background: bar.bg }">
      <span class="w-2.5 h-2.5 rounded-full flex-none" :style="{ background: bar.dot, boxShadow: `0 0 0 4px ${bar.halo}` }"></span>
      <span class="flex-1">{{ bar.text }}</span>
      <span class="tnum" :style="{ color: bar.dim }">Смена {{ elapsedText }}</span>
    </div>

    <!-- До смены: статус и кнопка настроек. -->
    <div class="absolute inset-x-4 z-10 flex items-center" :class="active ? 'justify-end' : 'justify-between'" :style="{ top: active ? 'calc(var(--sat) + 56px)' : 'calc(var(--sat) + 12px)' }">
      <span v-if="!active" class="inline-flex items-center gap-2 h-10 px-3.5 rounded-full bg-white shadow-chip font-semibold text-sm">
        <span class="w-2 h-2 rounded-full" :style="{ background: sh.shift?.status === 'done' ? '#15803D' : '#64748B' }"></span>{{ pill }}
      </span>
      <button type="button" class="rounded-full p-0 border-0 bg-transparent shadow-chip" aria-label="Настройки и профиль" @click="router.push('/settings')">
        <Avatar :user="session.user" :size="44" ring />
      </button>
    </div>

    <!-- «Маршрут обновлён» — тёмная плашка, одного вида везде. -->
    <Transition name="drop">
      <div v-if="sh.toast" role="alert" class="absolute inset-x-4 z-20 flex gap-3 items-center px-3.5 py-3 rounded-[14px] bg-side text-white shadow-toast" :style="{ top: bannerTop }" @click="sh.toast = null">
        <RefreshCw :size="20" color="#93C5FD" class="flex-none" />
        <span class="flex-1 text-sm leading-[1.4]"><template v-if="isRouteToast"><b>Маршрут обновлён.</b> </template>{{ sh.toast.text }}</span>
      </div>
    </Transition>

    <div v-if="banner && !sh.toast" :role="banner.tone === 'error' ? 'alert' : 'status'" class="absolute inset-x-4 z-20 flex gap-3 px-3.5 py-3 rounded-[14px] text-sm leading-[1.4] shadow-banner border" :class="toneClass[banner.tone]" :style="{ top: bannerTop }">
      <span class="flex flex-col gap-[3px] flex-1"><b>{{ banner.title }}</b><span>{{ banner.text }}</span></span>
      <button v-if="banner.close" type="button" class="w-7 h-7 -mr-1 -mt-0.5 border-0 bg-transparent flex items-center justify-center opacity-70" aria-label="Скрыть" @click="banner.close()"><X :size="18" /></button>
    </div>

    <!-- Нижний лист. -->
    <section ref="sheetRef" class="absolute inset-x-0 bottom-0 z-10 bg-white rounded-t-3xl shadow-sheet px-5 pt-2.5 flex flex-col gap-3.5" :style="{ paddingBottom: 'calc(var(--sab) + 24px)', maxHeight: '62%' }">
      <span class="self-center w-10 h-[5px] rounded-[3px] bg-line-2 flex-none"></span>

      <!-- Загрузка -->
      <template v-if="!sh.loaded && !sh.shift">
        <div class="flex flex-col gap-1"><h1 class="h2">Загружаем маршрут…</h1><span class="hint">Получаем заказы на сегодня</span></div>
        <div aria-hidden="true" class="flex flex-col gap-[18px] pt-1.5">
          <span v-for="w in [0, 180, 220]" :key="w" class="flex gap-3 items-center"><span class="w-7 h-7 rounded-full skeleton"></span><span class="h-3.5 rounded-[7px] skeleton" :style="{ width: w ? w + 'px' : undefined, flex: w ? 'none' : 1 }"></span><span class="flex-1"></span><span class="w-12 h-3.5 rounded-[7px] skeleton"></span></span>
        </div>
        <button type="button" class="btn btn-lg" disabled>Начать смену</button>
      </template>

      <!-- Смена идёт -->
      <template v-else-if="active">
        <template v-if="sh.gps === 'off'">
          <div class="flex flex-col gap-1.5 p-[18px] rounded-2xl bg-danger-soft">
            <span class="font-head text-[21px] font-extrabold">Смена на паузе</span>
            <span class="text-ink-2 leading-[1.45]">Маршрут и заказы сохранены. Как только геолокация включится, передача продолжится.</span>
          </div>
          <button type="button" class="btn btn-primary" @click="openLocationSettings">Открыть настройки</button>
        </template>
        <template v-else-if="sh.next">
          <div class="flex justify-between items-center">
            <span class="text-muted text-sm font-semibold">Следующий · {{ sh.closedCount + 1 }} из {{ sh.liveStops.length }}</span>
            <span class="flex gap-1" :aria-label="`Выполнено ${sh.closedCount} из ${sh.liveStops.length}`">
              <span v-for="(s, i) in progress" :key="i" class="h-1.5 rounded-[3px]" :style="{ width: progressW + 'px', background: s }"></span>
            </span>
          </div>
          <button type="button" class="flex flex-col gap-2.5 p-4 rounded-2xl bg-primary-soft text-left border-0 font-[inherit] text-ink" @click="openStop(sh.next.orderId)">
            <span class="font-head text-[21px] font-extrabold leading-tight">{{ sh.next.address }}</span>
            <span class="flex flex-wrap gap-2">
              <span v-if="nextWin" class="chip" :class="{ 'bg-warn-soft! text-warn-ink': nextLate }">Окно {{ nextWin }}</span>
              <span v-if="sh.next.eta" class="chip tnum" :class="{ 'bg-warn-soft! text-warn-ink': nextLate }">Прибытие {{ nextLate ? '~' : '' }}{{ sh.next.eta }}</span>
              <span v-if="nextDist" class="chip">{{ nextDist }}</span>
            </span>
            <span class="text-primary-ink font-semibold text-[15px]">Открыть заказ ›</span>
          </button>
          <span v-if="sh.moreText" class="text-primary font-semibold text-sm -mt-1">{{ sh.moreText }}</span>
          <div class="flex gap-2.5">
            <BusyButton :busy="recalcBusy" variant="" :lg="false" class="flex-1" @click="recalc"><RefreshCw :size="18" />Перестроить</BusyButton>
            <button type="button" class="btn flex-1" @click="listOpen = true"><List :size="18" />Все заказы</button>
          </div>
        </template>
        <template v-else-if="!sh.liveStops.length">
          <div class="flex flex-col gap-1.5 p-[18px] rounded-2xl bg-soft">
            <span class="font-head text-[21px] font-extrabold">Ждём заказы</span>
            <span class="text-ink-2 leading-[1.45]">Оператор ещё не назначил заказы. Маршрут появится здесь сам, а вы получите уведомление.</span>
          </div>
        </template>
        <template v-else>
          <div class="flex flex-col gap-1.5 p-[18px] rounded-2xl bg-ok-bg">
            <span class="font-head text-[21px] font-extrabold">Все заказы выполнены</span>
            <span class="text-ink-2 leading-[1.45]">{{ sh.endsAtBase ? `Маршрут закончен. Можно вернуться на базу (${sh.shift.end.label}) и завершить смену.` : 'Маршрут закончен. Можно завершать смену.' }}</span>
          </div>
          <button type="button" class="btn" @click="listOpen = true"><List :size="18" />Все заказы</button>
        </template>
        <button type="button" class="btn" :class="allDone ? 'btn-primary btn-lg' : 'btn-danger-soft h-12!'" @click="endOpen = true">Завершить смену</button>
      </template>

      <!-- До смены -->
      <template v-else-if="ready">
        <div class="flex flex-col gap-1">
          <h1 class="h2">{{ sh.liveStops.length ? 'Маршрут на сегодня' : 'Маршрут ещё не готов' }}</h1>
          <span class="text-muted text-sm">{{ readySub }}</span>
        </div>
        <template v-if="sh.liveStops.length">
          <ol class="list-none m-0 p-0 flex flex-col gap-0.5 overflow-y-auto min-h-0">
            <li v-for="(s, i) in sh.liveStops.slice(0, 3)" :key="s.orderId">
              <button type="button" class="w-full flex gap-3 items-center py-2 border-0 bg-transparent text-left font-[inherit] text-ink" @click="openStop(s.orderId)">
                <StopBadge :stop="s" :n="i + 1" />
                <span class="flex-1 min-w-0 flex flex-col">
                  <span class="font-medium">{{ s.address }}<template v-if="s.addressExtra">, {{ s.addressExtra }}</template></span>
                  <span v-if="sh.toast?.newIds?.includes(s.orderId)" class="text-warn text-[13px] font-semibold">новый заказ №{{ s.number }}</span>
                  <span v-else-if="winOf(s)" class="text-muted text-[13px]">окно {{ winOf(s) }}</span>
                </span>
                <span class="text-muted text-sm tnum">{{ s.eta ? '~' + s.eta : '' }}</span>
              </button>
            </li>
          </ol>
          <button type="button" class="btn-link text-sm text-left" @click="listOpen = true">{{ readyMore }}</button>
        </template>
        <div v-else class="flex gap-3.5 items-start p-4 rounded-2xl bg-soft">
          <span class="w-10 h-10 rounded-xl bg-white flex items-center justify-center flex-none"><CalendarDays :size="22" color="#334155" /></span>
          <span class="flex flex-col gap-1 leading-[1.45]"><b>Оператор ещё распределяет заказы</b><span class="text-muted text-[15px]">Маршрут появится здесь сам, обновлять экран не нужно. Смену можно начать уже сейчас.</span></span>
        </div>
        <span v-if="startNote" class="text-muted text-sm text-center leading-[1.4]">{{ startNote }}</span>
        <button v-if="gpsBlocked" type="button" class="btn btn-primary btn-lg" @click="openLocationSettings">Открыть настройки</button>
        <button v-else type="button" class="btn btn-primary btn-lg" :disabled="!canStart" @click="router.push('/consent')"><Play :size="20" fill="currentColor" stroke="none" />Начать смену</button>
      </template>

      <!-- Нет смены -->
      <template v-else>
        <div class="flex flex-col gap-1">
          <h1 class="h2">{{ doneToday ? 'Смена завершена' : 'На сегодня смены нет' }}</h1>
          <span class="text-muted text-sm">{{ doneToday ? doneSummary : session.org?.name }}</span>
        </div>
        <div class="flex gap-3.5 items-start p-4 rounded-2xl bg-soft">
          <span class="w-10 h-10 rounded-xl bg-white flex items-center justify-center flex-none"><CalendarDays :size="22" color="#334155" /></span>
          <span class="flex flex-col gap-1 leading-[1.45]"><b>{{ emptyTitle }}</b><span class="text-muted text-[15px]">{{ emptyText }}</span></span>
        </div>
        <span v-if="sh.error" class="hint err">{{ sh.error }}</span>
      </template>
    </section>

    <StopsSheet
      :open="listOpen"
      :stops="sh.stops"
      :next-id="active ? sh.next?.orderId : null"
      :summary="listSummary"
      :more="sh.moreText"
      :end-base="sh.shift?.end?.kind === 'base' ? sh.shift.end : null"
      :end-eta="sh.shift?.endEta"
      :tz="sh.tz"
      @close="listOpen = false"
      @select="(id) => { listOpen = false; openStop(id); }"
    />

    <OrderSheet
      :stop="selected"
      :index="selectedIndex"
      :next-id="active ? sh.next?.orderId : null"
      :can-mark="active"
      :travel-min="travelMin"
      :photo="selected ? sh.photos[selected.orderId] : null"
      :queued="selectedQueued"
      :next-available="active && !!sh.next"
      :tz="sh.tz"
      @close="selectedId = null"
      @mark="(done) => { markDone = done; markOpen = true; }"
      @next="selectedId = sh.next?.orderId || null"
    />

    <MarkSheet :open="markOpen" :done="markDone" :stop="selected" :online="sh.online" @close="markOpen = false" @submit="submitMark" />

    <Sheet :open="endOpen" label="Завершить смену?" :busy="endBusy" @close="endOpen = false">
      <template #head><h2 class="h2">Завершить смену?</h2></template>
      <p class="m-0 text-ink-2 leading-normal">{{ endText }}</p>
      <div v-if="sh.unsentTotal && !sh.online" class="alert alert-neutral"><span>Данные без сети ({{ unsentText }}) отправятся, когда появится интернет. Не выходите из учётной записи до этого.</span></div>
      <template #foot>
        <BusyButton :busy="endBusy" variant="btn-danger" busy-label="Завершаем…" @click="finish">Завершить смену</BusyButton>
        <button type="button" class="btn" :disabled="endBusy" @click="endOpen = false">Продолжить работу</button>
      </template>
    </Sheet>
  </div>
</template>

<script setup>
// Главный экран: маршрут на день до смены, «Смена идёт» во время смены.
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Play, RefreshCw, List, CalendarDays, X } from 'lucide-vue-next';
import RouteMap from '../components/RouteMap.vue';
import Avatar from '../components/Avatar.vue';
import StopBadge from '../components/StopBadge.vue';
import StopsSheet from '../components/StopsSheet.vue';
import OrderSheet from '../components/OrderSheet.vue';
import MarkSheet from '../components/MarkSheet.vue';
import Sheet from '../components/Sheet.vue';
import BusyButton from '../components/BusyButton.vue';
import { useSession } from '../stores/session.js';
import { useShift, isOpen } from '../stores/shift.js';
import { openLocationSettings } from '../lib/tracker.js';
import { serverNow, onClockChange } from '../lib/clock.js';
import { km, duration, elapsed, windowText, ordersWord, toMin, minutesNow, hm, dayLabel, haversine, plural } from '../lib/format.js';
import { outbox } from '../lib/db.js';

const router = useRouter();
const session = useSession();
const sh = useShift();

const mapRef = ref(null);
const sheetRef = ref(null);
const sheetH = ref(300);
const listOpen = ref(false);
const selectedId = ref(null);
const markOpen = ref(false);
const markDone = ref(true);
const endOpen = ref(false);
const endBusy = ref(false);
const recalcBusy = ref(false);
const now = ref(serverNow());
const queuedIds = ref([]);

const active = computed(() => sh.shift?.status === 'active');
const ready = computed(() => sh.shift?.status === 'ready');
const doneToday = computed(() => sh.shift?.status === 'done');
const allDone = computed(() => active.value && sh.liveStops.length > 0 && !sh.openStops.length);
const gpsBlocked = computed(() => sh.gps === 'off' && !active.value);

const mapStops = computed(() => (sh.shift && ['ready', 'active'].includes(sh.shift.status) ? sh.liveStops : []));
const mapPadding = computed(() => ({ top: active.value ? 150 : 110, bottom: sheetH.value + 24, left: 40, right: 40 }));

let ro = null;
let tick = null;
let offClock = null;
onMounted(() => {
  ro = new ResizeObserver(() => { if (sheetRef.value) sheetH.value = sheetRef.value.offsetHeight; });
  if (sheetRef.value) ro.observe(sheetRef.value);
  tick = setInterval(() => { now.value = serverNow(); }, 20_000);
  offClock = onClockChange(() => { now.value = serverNow(); });
  if (!sh.loaded) sh.load();
  else sh.load({ silent: true });
});
onBeforeUnmount(() => { ro?.disconnect(); clearInterval(tick); offClock?.(); });

// ---------- Индикатор передачи ----------

const bar = computed(() => {
  if (sh.gps === 'off') return { bg: '#991B1B', dot: '#FCA5A5', halo: 'rgba(252,165,165,.3)', dim: '#FECACA', text: 'Геолокация выключена' };
  if (sh.gps === 'weak') return { bg: '#9A3412', dot: '#FDBA74', halo: 'rgba(253,186,116,.3)', dim: '#FED7AA', text: 'Слабый сигнал GPS' };
  if (!sh.online) return { bg: '#334155', dot: '#CBD5E1', halo: 'rgba(203,213,225,.3)', dim: '#E2E8F0', text: 'Нет интернета · данные копятся' };
  if (sh.gps === 'idle') return { bg: '#1E3A8A', dot: '#93C5FD', halo: 'rgba(147,197,253,.3)', dim: '#DBEAFE', text: 'Определяем местоположение…' };
  return { bg: '#166534', dot: '#86EFAC', halo: 'rgba(134,239,172,.3)', dim: '#DCFCE7', text: 'Идёт передача геолокации' };
});
const elapsedText = computed(() => (sh.shift?.startedAt ? elapsed(now.value - Date.parse(sh.shift.startedAt)) : '0:00'));

const pill = computed(() => {
  if (ready.value) return 'Смена не начата';
  if (doneToday.value) return 'Смена завершена';
  return 'Смены нет';
});

// ---------- Плашки ----------

const toneClass = {
  warn: 'bg-warn-soft border-warn-line text-warn-dark',
  error: 'bg-danger-soft border-danger-line text-danger-dark',
  neutral: 'bg-soft border-line-2 text-ink-2'
};
const bannerTop = computed(() => (active.value ? 'calc(var(--sat) + 112px)' : 'calc(var(--sat) + 64px)'));
const isRouteToast = computed(() => /^Оператор/.test(sh.toast?.text || ''));

const tz = computed(() => sh.tz);
const nowMin = computed(() => minutesNow(now.value, tz.value));
const savedAtText = computed(() => (sh.savedAt ? hm(sh.savedAt) : ''));

const banner = computed(() => {
  if (active.value) {
    if (sh.gps === 'off') return { tone: 'error', title: 'Передача остановлена', text: 'Геолокация выключена в настройках телефона. Включите её, чтобы продолжить смену.' };
    if (!sh.online) return { tone: 'neutral', title: 'Нет интернета', text: 'Точки пути и отметки по заказам сохраняются на телефоне и отправятся, когда появится сеть. Маршрут работает.' };
    if (sh.gps === 'weak') return { tone: 'warn', title: 'Не удаётся определить место', text: 'Вы, вероятно, в помещении. Путь продолжится, когда сигнал вернётся.' };
    if (sh.shift.shiftEndAt && now.value > Date.parse(sh.shift.shiftEndAt)) {
      return { tone: 'warn', title: 'Плановое время смены закончилось', text: `Смена шла до ${sh.shift.shiftEnd}. Если вы закончили, завершите её, иначе сервер закроет смену в ${hm(sh.shift.autoCloseAt, tz.value)}.` };
    }
    if (nextLate.value) return { tone: 'warn', title: 'Опаздываете к заказу', text: `Прибытие ~${sh.next.eta}${sh.next.windowTo ? `, окно до ${sh.next.windowTo}` : ''}. Оператор уже видит опоздание, ничего делать не нужно.` };
    return null;
  }
  if (gpsBlocked.value) return { tone: 'error', title: 'Геолокация выключена', text: 'Без неё смену не начать. Включите геолокацию в настройках телефона.' };
  const n = sh.visibleNotices[0];
  if (n) return { tone: 'warn', title: 'Вчерашняя смена закрыта автоматически', text: `Вы не нажали «Завершить смену», сервер закрыл её в ${hm(n.endedAt, tz.value)}. Оператор видит пометку.`, close: () => sh.dismissNotice(n.shiftId) };
  if (!sh.online && sh.shift) return { tone: 'neutral', title: 'Нет интернета', text: `Показан маршрут, сохранённый в ${savedAtText.value}. Смену можно начать: точки пути и отметки по заказам сохранятся и отправятся позже.` };
  if (!sh.online) return { tone: 'neutral', title: 'Нет интернета', text: 'Маршрут появится, когда телефон подключится к сети.' };
  return null;
});

// ---------- До смены ----------

const winOf = (s) => windowText(s);
const routeSummary = computed(() => {
  const s = sh.shift;
  if (!s) return '';
  const n = sh.liveStops.length;
  const parts = [`${n} ${ordersWord(n)}`];
  if (s.routeM) parts.push(km(s.routeM));
  if (s.durationMin) parts.push('~' + duration(s.durationMin));
  return parts.join(' · ');
});
const readySub = computed(() => (sh.liveStops.length ? routeSummary.value : 'Заказов пока нет') + ` · смена ${sh.shift.shiftStart}–${sh.shift.shiftEnd}`);
const readyMore = computed(() => {
  const rest = sh.liveStops.length - 3;
  if (rest > 0) return `Ещё ${rest} ${ordersWord(rest)} ${sh.endsAtBase ? 'и возврат на базу' : 'и можно завершать'}`;
  return sh.endsAtBase ? 'Все заказы и возврат на базу' : 'Все заказы';
});
const canStart = computed(() => ready.value && sh.shift.date === sh.today);
const startNote = computed(() => {
  if (!ready.value) return '';
  const s = sh.shift;
  const start = toMin(s.shiftStart);
  if (start != null && nowMin.value < start - 30) return `Смена по плану с ${s.shiftStart}. Начать можно и раньше.`;
  return '';
});

// ---------- Нет смены ----------

const emptyTitle = computed(() => {
  if (sh.upcoming) return `Следующая смена ${dayLabel(sh.upcoming.date, sh.today)}`;
  return doneToday.value ? 'Новых смен пока нет' : 'Смену ещё не отправили';
});
const emptyText = computed(() => {
  const u = sh.upcoming;
  if (u) return `${u.shiftStart}–${u.shiftEnd}, ${u.stops} ${ordersWord(u.stops)}. Маршрут на день появится здесь, обновлять экран не нужно.`;
  return 'Когда оператор отправит смену к выполнению, маршрут на день появится здесь сам.';
});
const doneSummary = computed(() => {
  const s = sh.liveStops;
  const done = s.filter((x) => x.status === 'done').length;
  return `Выполнено ${done} из ${s.length} ${plural(s.length, 'заказа', 'заказов', 'заказов')}`;
});

// ---------- Во время смены ----------

const nextWin = computed(() => (sh.next ? windowText(sh.next) : ''));
const nextLate = computed(() => !!sh.next && sh.next.lateMin > 0);
const nextDist = computed(() => (sh.next && sh.position ? km(haversine(sh.position, sh.next)) : ''));
const progressW = computed(() => Math.max(8, Math.min(22, Math.floor(160 / Math.max(1, sh.liveStops.length)))));
const progress = computed(() => sh.liveStops.map((s) => (s.status === 'done' ? '#15803D' : s.status === 'failed' ? '#B91C1C' : s.orderId === sh.next?.orderId ? '#1D4ED8' : '#E2E8F0')));
const listSummary = computed(() => (active.value ? `Выполнено ${sh.closedCount} из ${sh.liveStops.length}` : routeSummary.value));

const endText = computed(() => {
  const n = sh.openStops.length;
  if (!n) return 'Передача геолокации остановится. Смена появится у оператора как завершённая.';
  return `Осталось ${n} ${ordersWord(n)}. ${n === 1 ? 'Он вернётся' : 'Они вернутся'} оператору как ${n === 1 ? 'невыполненный' : 'невыполненные'}, он сможет передать их другому сотруднику. Передача геолокации остановится.`;
});
const unsentText = computed(() => {
  const p = sh.unsent.point || 0;
  const m = (sh.unsent.complete || 0) + (sh.unsent.start || 0) + (sh.unsent.finish || 0);
  return [p ? `${p} ${plural(p, 'точка', 'точки', 'точек')}` : '', m ? `${m} ${plural(m, 'отметка', 'отметки', 'отметок')}` : ''].filter(Boolean).join(', ');
});

async function recalc() {
  if (!sh.online) return sh.showToast('Чтобы перестроить маршрут, нужна сеть.');
  recalcBusy.value = true;
  try {
    await sh.recalculate();
    sh.showToast('Порядок точек пересчитан от вашего места.');
  } catch (e) {
    sh.showToast(e.isNetwork ? 'Чтобы перестроить маршрут, нужна сеть.' : e.message);
  } finally {
    recalcBusy.value = false;
  }
}

async function finish() {
  endBusy.value = true;
  try {
    await sh.finish();
    endOpen.value = false;
    await nextTick();
    mapRef.value?.fit();
  } finally {
    endBusy.value = false;
  }
}

// ---------- Заказ ----------

const selected = computed(() => sh.stops.find((s) => s.orderId === selectedId.value) || null);
const selectedIndex = computed(() => {
  const i = sh.liveStops.findIndex((s) => s.orderId === selectedId.value);
  return i >= 0 ? i + 1 : '';
});
const travelMin = computed(() => {
  const s = selected.value;
  if (!s?.eta || !isOpen(s)) return null;
  const d = toMin(s.eta) - nowMin.value;
  return d >= 0 ? d : null;
});
const selectedQueued = computed(() => !!selected.value && queuedIds.value.includes(selected.value.orderId));

async function refreshQueued() {
  if (!sh.shift) return;
  queuedIds.value = (await outbox.pending(sh.shift.id)).filter((p) => p.kind === 'complete').map((p) => p.payload.orderId);
}

// Отметка ушла на сервер — убираем «сохранена на телефоне».
watch(() => sh.unsent.complete, () => { if (selectedId.value) refreshQueued(); });

function openStop(id) {
  selectedId.value = id;
  refreshQueued();
}

async function submitMark(data, resolve, reject) {
  try {
    await sh.complete(selectedId.value, data);
    markOpen.value = false;
    await refreshQueued();
    resolve();
  } catch (e) {
    reject(e);
  }
}
</script>

<style scoped>
.drop-enter-active, .drop-leave-active { transition: transform .25s, opacity .25s; }
.drop-enter-from, .drop-leave-to { transform: translateY(-12px); opacity: 0; }
</style>
