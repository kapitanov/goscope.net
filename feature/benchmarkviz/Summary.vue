<!-- eslint-disable vue/multi-word-component-names -->

<script setup lang="ts">
import { Output, packageNames } from './impl';

const props = defineProps({
  data: { type: Object, default: null }
});
const packages = computed(() => (props.data ? packageNames(props.data as Output) : []));
</script>

<template>
  <div class="flex flex-row gap-1 flex-wrap">
    <Badge v-if="packages.length" name="pkg" :value="packages.join(', ')" />
    <Badge v-if="props.data.goos" name="os" :value="props.data.goos" />
    <Badge v-if="props.data.goarch" name="arch" :value="props.data.goarch" />
    <Badge v-if="props.data.cpu" name="cpu" :value="props.data.cpu" />
  </div>
</template>
