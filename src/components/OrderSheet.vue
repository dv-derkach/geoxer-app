<template>
  <Sheet :open="!!stop" :label="stop ? `Заказ №${stop.number}` : ''" divider @close="$emit('close')">
    <template #head>
      <div v-if="stop" class="flex items-center gap-2.5">
        <h2 class="h2 flex-1">Заказ №{{ stop.number }}</h2>
        <span class="px-2.5 py-1 rounded-lg text-[13px] font-semibold flex-none" :style="{ background: chip[1], color: chip[2] }">{{ chip[0] }}</span>
      </div>
    </template>

    <template v-if="stop">
      <div v-if="banner" :role="banner.tone === 'error' ? 'alert' : 'status'" class="alert" :class="'alert-' + banner.tone">
        <b>{{ banner.title }}</b><span>{{ banner.text }}</span>
      </div>

      <section class="flex-none rounded-2xl overflow-hidden border border-line bg-white">
        <div class="relative h-[150px]">
          <RouteMap :focus="{ lat: stop.lat, lng: stop.lng, label: index, cancelled: stop.status === 'cancelled' }" :interactive="false" />
        </div>
        <div class="px-4 py-3.5 flex flex-col gap-2.5">
          <span class="font-head text-[22px] font-extrabold leading-tight" :class="{ 'line-through text-muted': stop.status === 'cancelled' }">{{ stop.address }}</span>
          <span v-if="stop.addressExtra" class="hint">{{ stop.addressExtra }}</span>
          <div v-if="open" class="grid grid-cols-3 gap-2">
            <div class="px-2.5 py-2 rounded-[10px] flex flex-col" :class="late ? 'bg-warn-soft text-warn-ink' : 'bg-soft'"><span class="text-xs" :class="late ? 'text-warn-ink' : 'text-muted'">Окно</span><span class="font-bold text-sm">{{ win || 'Без окна' }}</span></div>
            <div class="px-2.5 py-2 rounded-[10px] flex flex-col" :class="late ? 'bg-warn-soft text-warn-ink' : 'bg-soft'"><span class="text-xs" :class="late ? 'text-warn-ink' : 'text-muted'">Прибытие</span><span class="font-bold text-sm tnum">{{ stop.eta ? (late ? '~' : '') + stop.eta : '—' }}</span></div>
            <div class="px-2.5 py-2 rounded-[10px] flex flex-col bg-soft"><span class="text-xs text-muted">В пути</span><span class="font-bold text-sm">{{ travel || '—' }}</span></div>
          </div>
          <div v-if="stop.comment" class="flex gap-2.5 px-3 py-2.5 rounded-[10px] bg-amber-soft border border-amber-line text-sm leading-[1.4]"><MessageSquare :size="18" class="flex-none text-[#B45309]" /><span class="text-ink-2">{{ stop.comment }}</span></div>
        </div>
      </section>

      <section v-if="result" class="flex-none rounded-2xl p-4 flex flex-col gap-2 border" :style="{ background: result.bg, borderColor: result.line }">
        <span class="font-bold">{{ result.title }}</span>
        <span v-if="stop.resultComment" class="text-ink-2 text-[15px] leading-[1.45]">{{ stop.resultComment }}</span>
        <img v-if="photo" :src="photo" alt="Фото к отметке" class="w-20 h-20 rounded-xl object-cover" />
        <span v-else-if="stop.hasPhoto" class="inline-flex items-center gap-1.5 text-sm text-ink-2"><ImageIcon :size="16" />Фото прикреплено</span>
      </section>
    </template>

    <template #foot>
      <template v-if="stop && open && canMark">
        <div class="flex gap-2.5">
          <button type="button" class="btn btn-danger-outline btn-lg flex-1" @click="$emit('mark', false)">Не выполнен</button>
          <button type="button" class="btn btn-ok btn-lg flex-[1.4]" @click="$emit('mark', true)"><Check :size="20" stroke-width="2.6" />Выполнен</button>
        </div>
      </template>
      <template v-else-if="stop">
        <span v-if="queued" class="inline-flex items-center gap-2 self-center px-3 py-1.5 rounded-full bg-soft text-ink-2 text-[13px] font-semibold"><WifiOff :size="14" />Отметка сохранена на телефоне, отправим, когда появится сеть</span>
        <span v-else-if="open && !canMark" class="hint text-center">Отмечать заказы можно после «Начать смену».</span>
        <button type="button" class="btn btn-primary btn-lg" @click="$emit(goNext ? 'next' : 'close')">{{ goNext ? 'К следующему заказу' : 'К маршруту' }}</button>
      </template>
    </template>
  </Sheet>
</template>

<script setup>
// Карточка заказа — нижний лист: адрес, окно, время прибытия, комментарий
// оператора; «Выполнен» / «Не выполнен» открывают окна отметки.
import { computed } from 'vue';
import { Check, MessageSquare, WifiOff, Image as ImageIcon } from 'lucide-vue-next';
import Sheet from './Sheet.vue';
import RouteMap from './RouteMap.vue';
import { windowText, duration, hm } from '../lib/format.js';

const props = defineProps({
  stop: Object,
  index: [Number, String], // номер точки в маршруте
  nextId: String,
  canMark: Boolean, // смена идёт
  travelMin: Number,
  photo: String,
  queued: Boolean,
  nextAvailable: Boolean,
  tz: String
});
defineEmits(['close', 'mark', 'next']);

const open = computed(() => ['assigned', 'enroute', 'created'].includes(props.stop?.status));
const goNext = computed(() => !open.value && props.nextAvailable);
const late = computed(() => open.value && props.stop?.lateMin > 0);
const win = computed(() => (props.stop ? windowText(props.stop) : ''));
const travel = computed(() => (props.travelMin != null ? duration(props.travelMin) : ''));

const chip = computed(() => {
  switch (props.stop?.status) {
    case 'done': return ['Выполнен', '#DCFCE7', '#166534'];
    case 'failed': return ['Не выполнен', '#FEE2E2', '#991B1B'];
    case 'cancelled': return ['Отменён', '#E2E8F0', '#334155'];
    default: return props.stop?.orderId === props.nextId ? ['В пути', '#DBEAFE', '#1E40AF'] : ['Назначен', '#F1F5F9', '#334155'];
  }
});

const banner = computed(() => {
  const s = props.stop;
  if (!s) return null;
  if (s.status === 'cancelled') return { tone: 'error', title: 'Оператор отменил заказ', text: (s.cancelReason ? `Причина: ${s.cancelReason}. ` : '') + 'Отмечать его не нужно. Маршрут уже пересчитан без этой точки.' };
  if (!open.value) return null;
  if (late.value) return { tone: 'warn', title: `Опаздываете на ~${s.lateMin} мин`, text: `${s.windowTo ? `Окно до ${s.windowTo}, п` : 'П'}рибытие ~${s.eta}. Оператор видит опоздание. Если клиента не будет, отметьте «Не выполнен».` };
  if (props.canMark && props.nextId && s.orderId !== props.nextId) return { tone: 'info', title: 'Это не следующий заказ', text: 'Если выполните этот, маршрут перестроится от вашего места.' };
  return null;
});

const result = computed(() => {
  const s = props.stop;
  if (!s) return null;
  const t = s.completedAt ? ' в ' + hm(s.completedAt, props.tz) : '';
  if (s.status === 'done') return { bg: '#F0FDF4', line: '#BBF7D0', title: 'Выполнен' + t };
  if (s.status === 'failed') return { bg: '#FEF2F2', line: '#FECACA', title: 'Не выполнен' + t + (s.failReason ? ' · ' + s.failReason : '') };
  return null;
});
</script>
