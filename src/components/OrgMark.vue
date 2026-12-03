<template>
  <span class="flex flex-none items-center justify-center rounded-xl font-bold overflow-hidden" :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.34) + 'px', background: org?.color?.bg || '#DBEAFE', color: org?.color?.fg || '#1E40AF' }">
    <img v-if="org?.logo" :src="org.logo" alt="" class="w-full h-full object-cover" />
    <template v-else>{{ org?.initials || '?' }}</template>
  </span>
</template>

<script setup>
defineProps({ org: Object, size: { type: Number, default: 44 } });
</script>
