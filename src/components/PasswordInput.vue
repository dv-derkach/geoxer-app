<template>
  <div class="relative">
    <input :id="id" v-model="model" class="input pr-13" :class="{ invalid }" :type="shown ? 'text' : 'password'" :autocomplete="autocomplete" :aria-invalid="invalid" :disabled="disabled" @keydown.enter="$emit('enter')" />
    <button type="button" class="absolute right-1 top-1 w-11 h-11 flex items-center justify-center border-0 bg-transparent text-muted" :aria-label="shown ? 'Скрыть пароль' : 'Показать пароль'" @click="shown = !shown">
      <EyeOff v-if="shown" :size="22" /><Eye v-else :size="22" />
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { Eye, EyeOff } from 'lucide-vue-next';
const model = defineModel();
defineProps({ id: String, invalid: Boolean, autocomplete: String, disabled: Boolean });
defineEmits(['enter']);
const shown = ref(false);
</script>
