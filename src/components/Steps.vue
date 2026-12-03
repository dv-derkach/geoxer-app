<template>
  <div class="steps" :aria-label="`Шаг ${step} из ${total}`"><span v-for="i in total" :key="i" :class="{ on: i <= step }"></span></div>
</template>

<script setup>
defineProps({ step: Number, total: { type: Number, default: 3 } });
</script>
