<template>
  <span class="w-7 h-7 rounded-full box-border flex items-center justify-center flex-none font-bold text-sm" :style="style">
    <Check v-if="stop.status === 'done'" :size="15" stroke-width="3" />
    <X v-else-if="stop.status === 'failed'" :size="15" stroke-width="3" />
    <Minus v-else-if="stop.status === 'cancelled'" :size="15" stroke-width="3" />
    <template v-else>{{ n }}</template>
  </span>
</template>

<script setup>
import { computed } from 'vue';
import { Check, X, Minus } from 'lucide-vue-next';
const props = defineProps({ stop: Object, n: Number, next: Boolean });
const style = computed(() => {
  switch (props.stop.status) {
    case 'done': return { background: '#15803D', color: '#fff' };
    case 'failed': return { background: '#B91C1C', color: '#fff' };
    case 'cancelled': return { background: '#E2E8F0', color: '#64748B' };
    default: return props.next ? { background: '#1D4ED8', color: '#fff' } : { border: '2px solid #1D4ED8', color: '#1D4ED8' };
  }
});
</script>
