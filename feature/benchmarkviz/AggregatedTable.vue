<!-- eslint-disable vue/multi-word-component-names -->

<script setup lang="ts">
import { AggregatedRow, Output, SortDirection, StatisticField, TimeFormat, aggregate, formatMetricName, formatStatisticValue } from './impl';

const props = defineProps({
  data: { type: Object, default: null },
  timeFormat: { type: String, default: null },
  cvThreshold: { type: Number, default: 10 },
  sortBy: { type: String, default: 'name' },
  sortDirection: { type: String, default: 'asc' }
});
const emit = defineEmits(['sort']);

const table = computed(() =>
  props.data
    ? aggregate(props.data as Output, {
        cvThreshold: props.cvThreshold,
        sortBy: props.sortBy,
        sortDirection: props.sortDirection as SortDirection
      })
    : null
);

const timeOptions = computed(() => ({ timeFormat: props.timeFormat as TimeFormat }));

function sort(column: string) {
  if (!table.value) {
    return;
  }
  const direction: SortDirection = table.value.sortBy === column && table.value.sortDirection === 'asc' ? 'desc' : 'asc';
  emit('sort', { sortBy: column, sortDirection: direction });
}

function sortIndicator(column: string): string {
  if (!table.value || table.value.sortBy !== column) {
    return '';
  }
  return table.value.sortDirection === 'asc' ? '\u2191' : '\u2193';
}

function metricName(name: string): string {
  return formatMetricName(name, timeOptions.value);
}

interface DisplayCell {
  median: string;
  min: string;
  max: string;
  stdDev: string;
  cv: number;
}

function displayCell(row: AggregatedRow, metric: string): DisplayCell | null {
  const stats = row.metrics[metric];
  if (!stats) {
    return null;
  }

  const formatted = (field: StatisticField) => formatStatisticValue(props.data as Output, stats, field, timeOptions.value);
  return { median: formatted('median'), min: formatted('min'), max: formatted('max'), stdDev: formatted('stdDev'), cv: stats.cv };
}

const rows = computed(() => {
  if (!table.value) {
    return [];
  }

  return table.value.rows.map((row) => ({
    row,
    cells: table.value!.metrics.map((metric) => ({ metric, cell: displayCell(row, metric) }))
  }));
});
</script>

<template>
  <div v-if="table" class="overflow-x-auto mt-3">
    <table class="table-auto border-collapse border border-cyan-700 w-full">
      <thead class="bg-cyan-700 text-white">
        <tr>
          <th class="text-start ps-2">
            <button type="button" class="font-semibold" @click="sort('name')">Benchmark {{ sortIndicator('name') }}</button>
          </th>
          <th class="text-end">
            <button type="button" class="font-semibold" @click="sort('samples')">n {{ sortIndicator('samples') }}</button>
          </th>
          <th v-for="metric in table.metrics" :key="metric" class="text-end whitespace-nowrap px-2">
            <button type="button" class="font-semibold" @click="sort(metric)">{{ metricName(metric) }} {{ sortIndicator(metric) }}</button>
          </th>
        </tr>
      </thead>
      <tbody class="font-mono text-sm">
        <tr
          v-for="(entry, rowIndex) in rows"
          :key="entry.row.pkg + '\u0000' + entry.row.name"
          :class="{
            'bg-amber-100 dark:bg-amber-900/40': entry.row.unstable,
            'bg-gray-200 dark:bg-gray-800': !entry.row.unstable && rowIndex % 2 !== 0
          }"
        >
          <td class="text-start ps-2 py-2 whitespace-nowrap">{{ entry.row.name }}</td>
          <td class="text-end pe-2 py-2">{{ entry.row.samples }}</td>
          <td v-for="item in entry.cells" :key="item.metric" class="text-end px-2 py-2 whitespace-nowrap">
            <template v-if="item.cell">
              <div>{{ item.cell.median }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">
                {{ item.cell.min }}&ndash;{{ item.cell.max }} &middot; &sigma; {{ item.cell.stdDev }} &middot;
                <span :class="{ 'text-amber-800 dark:text-amber-400 font-semibold': item.cell.cv > table.cvThreshold }">
                  CV {{ item.cell.cv.toFixed(1) }}%
                </span>
              </div>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
