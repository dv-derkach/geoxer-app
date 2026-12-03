<template>
  <div class="flex flex-col gap-2">
    <div class="flex gap-2.5 items-center">
      <div v-if="model" class="relative w-16 h-16 rounded-xl overflow-hidden bg-line-2 flex-none">
        <img :src="model" alt="Прикреплённое фото" class="w-full h-full object-cover" />
        <button type="button" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-[rgba(15,23,42,.7)] text-white border-0 flex items-center justify-center p-0" aria-label="Убрать фото" :disabled="disabled" @click="model = null"><X :size="14" /></button>
      </div>
      <button v-else type="button" class="w-16 h-16 rounded-xl border-2 border-dashed border-line-2 bg-soft-2 flex flex-col items-center justify-center gap-0.5 text-ink-2 text-xs font-semibold flex-none" :disabled="disabled || busy" @click="choose = true">
        <LoaderCircle v-if="busy" :size="22" class="spin" /><Camera v-else :size="22" />{{ busy ? '' : 'Фото' }}
      </button>
      <span class="hint">{{ model ? 'Фото прикреплено' : 'Фото — по желанию' }}</span>
    </div>
    <span v-if="error" class="hint err">{{ error }}</span>
    <Sheet :open="choose" label="Фото" @close="choose = false">
      <template #head><h2 class="h2">Фото</h2></template>
      <button type="button" class="btn" @click="take('camera')"><Camera :size="20" />Сделать фото</button>
      <button type="button" class="btn" @click="take('gallery')"><Images :size="20" />Выбрать из галереи</button>
      <template #foot><button type="button" class="btn" @click="choose = false">Отмена</button></template>
    </Sheet>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { Camera, Images, X, LoaderCircle } from 'lucide-vue-next';
import Sheet from './Sheet.vue';
import { pickPhoto } from '../lib/photo.js';

const model = defineModel();
defineProps({ disabled: Boolean });
const choose = ref(false);
const busy = ref(false);
const error = ref('');

async function take(source) {
  choose.value = false;
  busy.value = true;
  error.value = '';
  try {
    const p = await pickPhoto(source);
    if (p) model.value = p;
  } catch {
    error.value = source === 'camera' ? 'Не удалось открыть камеру. Разрешите доступ в настройках телефона.' : 'Не удалось открыть галерею.';
  } finally {
    busy.value = false;
  }
}
</script>
