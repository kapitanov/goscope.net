<script setup lang="ts">
import { combineClasses } from '~/utils/classes';

const model = defineModel<string>({
  default: ''
});

const props = defineProps({
  class: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: false }
});

const lineCount = computed(() => (model.value ?? '').split('\n').length);

const textarea = ref<null | HTMLTextAreaElement>(null);

onMounted(() => {
  if (props.autofocus) {
    textarea.value?.focus();
  }
});

const borderClass = {
  flex: true,
  relative: true,
  rounded: true,
  border: true,
  'border-1': true,
  'bg-white': true,
  'dark:bg-surface': true,
  'border-gray-500': true,
  'dark:border-gray-600': true,
  'hover:border-cyan-700': true,
  'dark:hover:border-cyan-500': true,
  'focus:border-cyan-700': true,
  'dark:focus:border-cyan-500': true,
  'disabled:border-gray-500': true,
  'dark:disabled:border-gray-600': true,
  'disabled:text-gray-500': true,
  'dark:disabled:text-gray-400': true,
  'disabled:bg-gray-200': true,
  'dark:disabled:bg-gray-700': true,
  'h-64': true,
  'p-2': true,
  'overflow-y-scroll': true
};
const baseClass = {
  'font-mono': true,
  'bg-white': true,
  'dark:bg-surface': true,
  'disabled:text-gray-500': true,
  'dark:disabled:text-gray-400': true,
  'disabled:bg-gray-200': true,
  'dark:disabled:bg-gray-700': true
};
const numbersClass = {
  ...baseClass,
  'text-gray-400': true,
  'dark:text-gray-500': true,
  'pr-2': true,
  'border-r': true,
  'border-gray-500': true,
  'dark:border-gray-600': true,
  'hover:border-cyan-700': true,
  'dark:hover:border-cyan-500': true,
  'focus:border-cyan-700': true,
  'dark:focus:border-cyan-500': true,
  'disabled:border-gray-500': true,
  'dark:disabled:border-gray-600': true,
  '-my-2': true,
  'py-2': true,
  'text-right': true,
  'select-none': true,
  'user-select-none': true
};
const textareaClass = {
  ...baseClass,
  'text-foreground': true,
  'outline-none': true,
  'p-0': true,
  'pl-2': true,
  'overflow-clip': true
};
</script>

<template>
  <div :class="combineClasses(borderClass, props.class)">
    <div class="flex relative rounded w-full h-min min-h-full">
      <div :class="numbersClass">
        <div v-for="num in lineCount">{{ num }}</div>
      </div>
      <textarea
        ref="textarea"
        v-model="model"
        :class="combineClasses(textareaClass, props.class)"
        :placeholder="props.placeholder"
        :disabled="props.disabled"
      ></textarea>
    </div>
  </div>
</template>
