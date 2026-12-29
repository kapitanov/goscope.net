<!-- eslint-disable vue/multi-word-component-names -->

<script setup lang="ts">
import AggregatedTable from './AggregatedTable.vue';
import Summary from './Summary.vue';
import Table from './Table.vue';
import TimeFormatSelector from './TimeFormatSelector.vue';
import { Output, SortDirection, TimeFormat, asAggregatedMarkdown, asAggregatedText, asMarkdown, asText, wrapIntoComments } from './impl';
import { ICONS } from '~/const';

const props = defineProps({
  data: { type: Object, default: null },
  isDemo: { type: Boolean, default: false }
});
const emit = defineEmits(['reset']);
const snackbar = useSnackbar();

const timeFormat = ref('ns' as TimeFormat);
const view = ref<'raw' | 'aggregated'>('raw');
const sortBy = ref('name');
const sortDirection = ref<SortDirection>('asc');
const cvThreshold = ref(10);

const data = computed(() => props.data as Output | null);
const warnings = computed(() => data.value?.warnings ?? []);
const threshold = computed(() => (Number.isFinite(cvThreshold.value) ? cvThreshold.value : 10));
const exportOptions = computed(() => ({
  timeFormat: timeFormat.value,
  cvThreshold: threshold.value,
  sortBy: sortBy.value,
  sortDirection: sortDirection.value
}));

const markdownTextRepresentation = computed(() => {
  if (!data.value) {
    return '';
  }
  return view.value === 'aggregated' ? asAggregatedMarkdown(data.value, exportOptions.value) : asMarkdown(data.value, exportOptions.value);
});
const plainTextRepresentation = computed(() => {
  if (!data.value) {
    return '';
  }
  return view.value === 'aggregated' ? asAggregatedText(data.value, exportOptions.value) : asText(data.value, exportOptions.value);
});

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    snackbar.add({
      text: 'Copied to clipboard',
      type: 'success'
    });
  } catch (err: any) {
    snackbar.add({
      text: `Failed to copy: ${err.message || err}`,
      type: 'error'
    });
  }
}

function copyMarkdownHandler() {
  copyText(markdownTextRepresentation.value);
}
function copyPlainTextHandler() {
  copyText(plainTextRepresentation.value);
}
function copyCommentTextHandler() {
  copyText(wrapIntoComments(plainTextRepresentation.value));
}

const activeTab = ref('table');
const selectActiveTab = (tab: string) => {
  activeTab.value = tab;
};

const selectView = (value: string) => {
  view.value = value === 'aggregated' ? 'aggregated' : 'raw';
  useTrackEvent('select_item', { screen_name: 'benchmark', content_type: 'benchmark_view', content_id: view.value });
};

function onSort(value: { sortBy: string; sortDirection: SortDirection }) {
  sortBy.value = value.sortBy;
  sortDirection.value = value.sortDirection;
}
</script>

<template>
  <div class="flex gap-2 lg:items-end lg:flex-row flex-col mb-4">
    <Button align="center" class="grow lg:grow-0" @click="emit('reset')">
      <Icon :name="ICONS.RESET" />
      <span class="hidden md:inline">Try another benchmark</span>
    </Button>
    <h1 class="md:text-2xl text-xl font-semibold">
      <span>Benchmark viewer</span>
      <span v-if="props.isDemo" class="text-gray-500 dark:text-gray-400 text-balance break-all text-base font-normal ms-2">Displaying demo data</span>
    </h1>
    <div class="grow"></div>
  </div>

  <div class="flex flex-col lg:flex-row gap-1 mt-4 mb-4">
    <Button align="center" class="grow lg:grow-0" @click="copyMarkdownHandler">
      <Icon :name="ICONS.COPY" />
      <span class="hidden md:inline">Copy as MarkDown</span>
      <Icon :name="ICONS.MARKDOWN" />
    </Button>
    <Button align="center" class="grow lg:grow-0" @click="copyPlainTextHandler">
      <Icon :name="ICONS.COPY" />
      <span class="hidden md:inline">Copy as plain text</span>
      <Icon :name="ICONS.TEXT" />
    </Button>
    <Button align="center" class="grow lg:grow-0" @click="copyCommentTextHandler">
      <Icon :name="ICONS.COPY" />
      <span class="hidden md:inline">Copy as code comments</span>
      <Icon :name="ICONS.CODE" />
    </Button>

    <div class="grow"></div>

    <TabBar :active="activeTab" @select="selectActiveTab">
      <TabItem name="table"> Table </TabItem>
      <TabItem name="markdown"> Markdown </TabItem>
      <TabItem name="plain"> Plain text </TabItem>
    </TabBar>
  </div>

  <div class="mt-2 flex flex-wrap items-center gap-2">
    <Summary :data="props.data" />
    <div class="grow"></div>
    <TabBar :active="view" @select="selectView">
      <TabItem name="raw"> Raw </TabItem>
      <TabItem name="aggregated"> Aggregated </TabItem>
    </TabBar>
    <label v-if="view === 'aggregated'" class="flex items-center gap-1 text-sm whitespace-nowrap">
      <span>CV threshold</span>
      <input
        v-model.number="cvThreshold"
        type="number"
        min="0"
        step="1"
        class="w-16 px-1 py-0.5 border rounded border-gray-500 dark:border-gray-600 bg-white dark:bg-surface text-foreground"
      />
      <span>%</span>
    </label>
    <TimeFormatSelector v-model="timeFormat" />
  </div>

  <div v-if="warnings.length" class="mt-2 border border-amber-300 dark:border-amber-800 rounded bg-amber-50 dark:bg-amber-950">
    <details class="p-2">
      <summary class="cursor-pointer font-semibold text-amber-800 dark:text-amber-400">Warnings ({{ warnings.length }})</summary>
      <ul class="mt-1 font-mono text-xs overflow-x-auto">
        <li v-for="(warning, warningIndex) in warnings" :key="warningIndex" class="whitespace-pre">{{ warning }}</li>
      </ul>
    </details>
  </div>

  <div class="mt-2">
    <div v-if="activeTab === 'table'">
      <Table v-if="view === 'raw'" :data="props.data" :timeFormat="timeFormat" />
      <AggregatedTable
        v-else
        :data="props.data"
        :timeFormat="timeFormat"
        :cvThreshold="threshold"
        :sortBy="sortBy"
        :sortDirection="sortDirection"
        @sort="onSort"
      />
    </div>
    <div v-if="activeTab === 'markdown'">
      <CodeBlock :code="markdownTextRepresentation" :copyable="false" />
    </div>
    <div v-if="activeTab === 'plain'">
      <CodeBlock :code="plainTextRepresentation" :copyable="false" />
    </div>
  </div>
</template>
