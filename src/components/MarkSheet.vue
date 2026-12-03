<template>
  <Sheet :open="open" :label="done ? 'Заказ выполнен' : 'Почему не выполнен?'" :busy="busy" @close="$emit('close')">
    <template #head>
      <div class="flex flex-col gap-1">
        <h2 class="h2">{{ done ? 'Заказ выполнен' : 'Почему не выполнен?' }}</h2>
        <span class="hint">Заказ №{{ stop?.number }} · {{ stop?.address }}</span>
      </div>
    </template>

    <fieldset v-if="!done" class="border-0 m-0 p-0 flex flex-col gap-2">
      <legend class="sr-only">Причина</legend>
      <label v-for="r in FAIL_REASONS" :key="r" class="flex items-center gap-3 min-h-[52px] px-3.5 rounded-xl" :class="reason === r ? 'border-2 border-danger bg-danger-soft font-semibold' : 'border border-line-2'">
        <input v-model="reason" type="radio" name="reason" :value="r" class="w-5 h-5 accent-[#B91C1C]" :disabled="busy" />{{ r }}
      </label>
    </fieldset>

    <div class="field">
      <label for="mark-comment">{{ done ? 'Комментарий — по желанию' : other ? 'Комментарий (обязательно для «Другое»)' : 'Комментарий' }}</label>
      <textarea id="mark-comment" v-model="comment" class="input" :class="{ invalid: showErr }" :rows="done ? 3 : 2" :placeholder="done ? 'Например: передал соседу из кв. 37' : 'Что случилось?'" :disabled="busy" :aria-invalid="showErr"></textarea>
      <span v-if="showErr" role="alert" class="hint err">Опишите причину, чтобы оператор понял, что произошло.</span>
    </div>

    <PhotoField v-model="photo" :disabled="busy" />

    <template #foot>
      <span v-if="!online" class="inline-flex items-center gap-2 self-center px-3 py-1.5 rounded-full bg-soft text-ink-2 text-[13px] font-semibold"><WifiOff :size="14" />Нет сети — отправим, когда появится</span>
      <BusyButton :busy="busy" :variant="done ? 'btn-ok' : 'btn-danger'" :busy-label="'Сохраняем…'" @click="submit">
        {{ done ? 'Отметить «Выполнен»' : 'Отметить «Не выполнен»' }}
      </BusyButton>
    </template>
  </Sheet>
</template>

<script setup>
// Окна «Выполнен» / «Не выполнен»: комментарий и фото вводятся только здесь
// (docs/decisions.md, п. 6). Отметка сохраняется на телефоне сразу и уходит
// на сервер, когда есть сеть.
import { ref, computed, watch } from 'vue';
import { WifiOff } from 'lucide-vue-next';
import Sheet from './Sheet.vue';
import PhotoField from './PhotoField.vue';
import BusyButton from './BusyButton.vue';
import { FAIL_REASONS } from '../lib/format.js';

const props = defineProps({ open: Boolean, done: Boolean, stop: Object, online: Boolean });
const emit = defineEmits(['close', 'submit']);

const reason = ref(FAIL_REASONS[0]);
const comment = ref('');
const photo = ref(null);
const busy = ref(false);
const tried = ref(false);

watch(() => props.open, (o) => {
  if (o) {
    reason.value = FAIL_REASONS[0];
    comment.value = '';
    photo.value = null;
    tried.value = false;
    busy.value = false;
  }
});

const other = computed(() => !props.done && reason.value === 'Другое');
const showErr = computed(() => other.value && tried.value && !comment.value.trim());

async function submit() {
  tried.value = true;
  if (showErr.value) return;
  busy.value = true;
  try {
    await new Promise((resolve, reject) => emit('submit', { done: props.done, reason: props.done ? null : reason.value, comment: comment.value, photo: photo.value }, resolve, reject));
  } finally {
    busy.value = false;
  }
}
</script>
