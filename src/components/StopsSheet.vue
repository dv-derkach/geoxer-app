<template>
  <Sheet :open="open" label="Все заказы" full @close="$emit('close')">
    <template #head>
      <div class="flex flex-col gap-1">
        <h2 class="h2">Все заказы</h2>
        <span class="hint">{{ summary }}</span>
      </div>
    </template>
    <ol class="list-none m-0 p-0 flex flex-col">
      <li v-for="(s, i) in stops" :key="s.orderId">
        <button type="button" class="w-full flex gap-3 items-center py-2.5 border-0 bg-transparent text-left font-[inherit] text-ink" @click="$emit('select', s.orderId)">
          <StopBadge :stop="s" :n="s.status === 'cancelled' ? null : nums[s.orderId]" :next="s.orderId === nextId" />
          <span class="flex-1 min-w-0 flex flex-col">
            <span class="font-medium" :class="{ 'line-through text-muted': s.status === 'cancelled' }">{{ s.address }}</span>
            <span class="text-[13px]" :class="sub(s).cls">{{ sub(s).text }}</span>
          </span>
          <span class="text-sm text-muted tnum flex-none">{{ right(s) }}</span>
        </button>
      </li>
    </ol>
    <span v-if="more" class="text-primary font-semibold text-sm">{{ more }}</span>
    <div v-if="endBase" class="flex gap-3 items-center py-2 text-ink-2">
      <span class="w-7 h-7 rounded-md bg-side flex items-center justify-center flex-none"><Home :size="15" color="#fff" /></span>
      <span class="flex-1">{{ endBase.label }}<span v-if="endBase.address" class="text-muted"> · {{ endBase.address }}</span></span>
      <span v-if="endEta" class="text-sm text-muted tnum">~{{ endEta }}</span>
    </div>
  </Sheet>
</template>

<script setup>
import { computed } from 'vue';
import { Home } from 'lucide-vue-next';
import Sheet from './Sheet.vue';
import StopBadge from './StopBadge.vue';
import { windowText, hm } from '../lib/format.js';

const props = defineProps({ open: Boolean, stops: Array, nextId: String, summary: String, more: String, endBase: Object, endEta: String, tz: String });
defineEmits(['close', 'select']);

const nums = computed(() => {
  const m = {};
  let n = 0;
  for (const s of props.stops) if (s.status !== 'cancelled') m[s.orderId] = ++n;
  return m;
});

function sub(s) {
  if (s.status === 'cancelled') return { text: 'Отменён оператором', cls: 'text-muted' };
  if (s.status === 'done') return { text: 'Выполнен', cls: 'text-ok font-semibold' };
  if (s.status === 'failed') return { text: 'Не выполнен' + (s.failReason ? ' · ' + s.failReason : ''), cls: 'text-danger font-semibold' };
  if (s.lateMin > 0) return { text: `Опоздание ~${s.lateMin} мин`, cls: 'text-warn font-semibold' };
  const w = windowText(s);
  return { text: w ? 'окно ' + w : 'без окна', cls: 'text-muted' };
}

function right(s) {
  if (s.status === 'done' || s.status === 'failed') return s.completedAt ? hm(s.completedAt, props.tz) : '';
  if (s.status === 'cancelled') return '';
  return s.eta ? '~' + s.eta : '';
}
</script>
