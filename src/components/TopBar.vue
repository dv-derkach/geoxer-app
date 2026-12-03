<template>
  <div class="flex items-center gap-3 min-h-11">
    <button v-if="back" type="button" class="icon-btn" aria-label="Назад" @click="$emit('back')"><ChevronLeft :size="24" /></button>
    <h1 v-if="title" class="flex-1 m-0 font-head text-[22px] font-extrabold">{{ title }}</h1>
    <div v-else class="flex-1"><slot /></div>
    <slot name="right" />
  </div>
</template>

<script setup>
import { ChevronLeft } from 'lucide-vue-next';
defineProps({ title: String, back: { type: Boolean, default: true } });
defineEmits(['back']);
</script>
