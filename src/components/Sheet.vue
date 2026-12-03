<template>
  <Teleport to="body">
    <Transition name="sheet-fade">
      <div v-if="open" class="fixed inset-0 z-40 bg-[rgba(15,23,42,.55)]" @click="!busy && $emit('close')"></div>
    </Transition>
    <Transition name="sheet-up">
      <section
        v-if="open"
        role="dialog"
        aria-modal="true"
        :aria-label="label"
        class="fixed inset-x-0 bottom-0 z-50 flex flex-col bg-white rounded-t-3xl"
        :style="{ maxHeight: full ? 'calc(100% - var(--sat) - 24px)' : 'calc(100% - var(--sat) - 60px)', height: full ? 'calc(100% - var(--sat) - 24px)' : undefined }"
      >
        <div class="flex flex-col gap-2.5 px-5 pt-2.5 flex-none">
          <span class="self-center w-10 h-[5px] rounded-[3px] bg-line-2"></span>
          <slot name="head" />
        </div>
        <div class="flex-auto min-h-0 overflow-y-auto px-5 py-3.5 flex flex-col gap-3.5">
          <slot />
        </div>
        <div v-if="$slots.foot" class="flex-none px-5 pt-3 flex flex-col gap-2.5 bg-white" :class="{ 'border-t border-line': divider }" :style="{ paddingBottom: 'calc(var(--sab) + 20px)' }">
          <slot name="foot" />
        </div>
        <div v-else :style="{ height: 'calc(var(--sab) + 12px)' }"></div>
      </section>
    </Transition>
  </Teleport>
</template>

<script setup>
// Нижний лист (bottom sheet) по высоте содержимого: если не помещается,
// прокручивается середина, шапка и кнопки остаются на месте (docs/design.md).
import { watch, onBeforeUnmount } from 'vue';
import { onBack } from '../lib/back.js';

const props = defineProps({ open: Boolean, label: String, busy: Boolean, full: Boolean, divider: Boolean });
const emit = defineEmits(['close']);

// Открытый лист закрывается кнопкой «Назад» Android (пока не идёт отправка).
let off = null;
watch(() => props.open, (o) => {
  off?.();
  off = o ? onBack(() => { if (!props.busy) emit('close'); }) : null;
}, { immediate: true });
onBeforeUnmount(() => off?.());
</script>

<style>
.sheet-fade-enter-active, .sheet-fade-leave-active { transition: opacity .2s; }
.sheet-fade-enter-from, .sheet-fade-leave-to { opacity: 0; }
.sheet-up-enter-active, .sheet-up-leave-active { transition: transform .25s cubic-bezier(.2, .8, .2, 1); }
.sheet-up-enter-from, .sheet-up-leave-to { transform: translateY(100%); }
</style>
