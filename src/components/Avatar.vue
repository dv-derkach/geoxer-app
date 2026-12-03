<template>
  <span class="flex flex-none items-center justify-center overflow-hidden rounded-full bg-primary text-white font-bold" :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.32) + 'px', border: ring ? '2px solid #fff' : undefined }">
    <img v-if="user?.photo" :src="user.photo" alt="" class="w-full h-full object-cover" />
    <template v-else>{{ initials(user?.name) }}</template>
  </span>
</template>

<script setup>
import { initials } from '../lib/format.js';
defineProps({ user: Object, size: { type: Number, default: 44 }, ring: Boolean });
</script>
