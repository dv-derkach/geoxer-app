<template>
  <button :type="type" class="btn" :class="[variant, { 'btn-lg': lg }]" :disabled="disabled || busy" :aria-busy="busy">
    <LoaderCircle v-if="busy" :size="20" class="spin" />
    <template v-if="busy && busyLabel">{{ busyLabel }}</template>
    <slot v-else />
  </button>
</template>

<script setup>
import { LoaderCircle } from 'lucide-vue-next';
defineProps({ busy: Boolean, busyLabel: String, disabled: Boolean, variant: { type: String, default: 'btn-primary' }, lg: { type: Boolean, default: true }, type: { type: String, default: 'button' } });
</script>
