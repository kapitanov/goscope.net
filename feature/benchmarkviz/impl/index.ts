export const example = `goos: darwin
goarch: arm64
pkg: goscope.net/pprof/go-examples/benchmark
cpu: Apple M2
BenchmarkSearch/LinearSearch                7306            215740 ns/op           8.000 NumCPU      1000000 items/count         0 B/op          0 allocs/op
BenchmarkSearch/BinarySearch             7995318               149.5 ns/op         8.000 NumCPU      1000000 items/count         0 B/op          0 allocs/op
BenchmarkSearch/JumpSearch               1542253               931.4 ns/op         8.000 NumCPU      1000000 items/count         0 B/op          0 allocs/op
PASS
ok      goscope.net/pprof/go-examples/benchmark 5.671s`;

export interface Property {
  name: string;
  precision: number;
}

export interface Line {
  pkg: string;
  name: string;
  metrics: Record<string, number>; // Raw values by metric name, e.g. { 'ns/op': 123.567 }
}

export interface Output {
  goos: string;
  goarch: string;
  pkg: string;
  cpu: string;
  properties: Property[];
  lines: Line[];
  warnings: string[];
}

export function parse(input: string): Output {
  if (input.trim() === '') {
    throw new Error('Input is empty!');
  }

  const output: Output = {
    goos: '',
    goarch: '',
    pkg: '',
    cpu: '',
    properties: [] as Property[],
    lines: [] as Line[],
    warnings: [] as string[]
  };

  const state = { pkg: '' };
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    parseLine(i, lines[i]!, output, state);
  }

  if (output.lines.length === 0) {
    const detail = output.warnings.length > 0 ? ` ${output.warnings[0]}` : '';
    throw new Error(`No benchmark results found.${detail}`);
  }

  return output;
}

function parseLine(index: number, line: string, output: Output, state: { pkg: string }) {
  // Empty line.
  if (line.match(/^\s*$/)) {
    return;
  }

  // goos: $GOOS
  {
    const m = line.match(/^goos:\s(.+)$/);
    if (m) {
      output.goos = m[1]!;
      return;
    }
  }

  // goarch: $GOARCH
  {
    const m = line.match(/^goarch:\s(.+)$/);
    if (m) {
      output.goarch = m[1]!;
      return;
    }
  }

  // pkg: $GOPKG - starts a new package block.
  {
    const m = line.match(/^pkg:\s(.+)$/);
    if (m) {
      output.pkg = m[1]!;
      state.pkg = m[1]!;
      return;
    }
  }

  // cpu: $GOCPU
  {
    const m = line.match(/^cpu:\s(.+)$/);
    if (m) {
      output.cpu = m[1]!;
      return;
    }
  }

  // Benchmark line.
  if (parseBenchmarkLine(line, output, state.pkg)) {
    return;
  }

  // "PASS" line closes the current package block.
  if (line.match(/^PASS$/)) {
    state.pkg = '';
    return;
  }

  // Summary line - "ok {package} {duration}".
  if (line.match(/^ok\s.+$/)) {
    state.pkg = '';
    return;
  }

  // Any other line is kept as a warning instead of discarding the whole run.
  output.warnings.push(`At line ${index + 1}: ${line}`);
}

function parseBenchmarkLine(str: string, output: Output, pkg: string): boolean {
  const parts = str.trim().split(/\s+/);
  if (parts.length < 3) {
    return false;
  }

  const name = parts[0]!;
  if (!name.match(/^Benchmark\S*$/)) {
    return false;
  }

  // The second column is the raw b.N iteration count.
  if (!parts[1]!.match(/^\d+$/)) {
    return false;
  }

  // The remaining columns are "value unit" pairs.
  if ((parts.length - 2) % 2 !== 0) {
    return false;
  }

  const metrics: Record<string, number> = { N: parseInt(parts[1]!, 10) };
  for (let i = 2; i < parts.length; i += 2) {
    const value = parseFloat(parts[i]!);
    if (!Number.isFinite(value)) {
      return false;
    }
    metrics[parts[i + 1]!] = value;
  }

  output.lines.push({ pkg, name, metrics });

  for (const [metricName, value] of Object.entries(metrics)) {
    const property = getOrCreateProperty(output, metricName);
    property.precision = Math.max(property.precision, detectValuePrecision(value));
  }

  return true;
}

function getOrCreateProperty(output: Output, name: string): Property {
  // We don't have lots of rows and columns in benchmark outputs, so linear search should suffice.
  for (const property of output.properties) {
    if (property.name === name) {
      return property;
    }
  }

  const property: Property = { name, precision: 0 };
  output.properties.push(property);
  return property;
}

export function detectValuePrecision(value: number): number {
  let str = `${value}`;

  let i = str.indexOf('.');
  if (i < 0) {
    // Number is not a float.
    return 0;
  }

  // Trim non-meaningful zeros.
  while (str.length > 0 && str[str.length - 1] === '0') {
    str = str.substring(0, str.length - 1);
  }

  i = str.indexOf('.');
  const precision = str.length - i - 1;
  return precision;
}

export function packageNames(output: Output): string[] {
  const names = new Set<string>();
  for (const line of output.lines) {
    if (line.pkg) {
      names.add(line.pkg);
    }
  }
  if (names.size === 0 && output.pkg) {
    names.add(output.pkg);
  }
  return [...names];
}

export function hasMultiplePackages(lines: Line[]): boolean {
  const packages = new Set<string>();
  for (const line of lines) {
    if (line.pkg) {
      packages.add(line.pkg);
    }
  }
  return packages.size > 1;
}

export function displayBenchmarkName(pkg: string, name: string, multiplePackages: boolean): string {
  return multiplePackages && pkg ? `${pkg}/${name}` : name;
}

export interface Table {
  headers: TableHeader[];
  rows: TableRow[];
  maxNameWidth: number;
  multiplePackages: boolean;
}

export interface TableHeader {
  name: string;
  maxFormattedValueWidth: number;
  maxFormattedTextWidth: number;
}

export interface TableRow {
  pkg: string;
  name: string;
  formattedValues: string[]; // Values with proper formatting, e.g. '123.6'
  formattedTexts: string[]; // Values with proper formatting and unit, e.g. '123.6 sec'
}

export type TimeFormat = 'ns' | 'us' | 'ms' | 's';
export const defaultTimeFormat: TimeFormat = 'ns';

export interface TableOptions {
  timeFormat?: TimeFormat;
}

export function asTable(output: Output, options?: TableOptions): Table {
  const table: Table = {
    headers: [],
    rows: [],
    maxNameWidth: 0,
    multiplePackages: hasMultiplePackages(output.lines)
  };

  for (const property of output.properties) {
    table.headers.push({
      name: formatMetricName(property.name, options),
      maxFormattedValueWidth: 0,
      maxFormattedTextWidth: 0
    });
  }

  for (const line of output.lines) {
    const name = displayBenchmarkName(line.pkg, line.name, table.multiplePackages);
    table.maxNameWidth = Math.max(table.maxNameWidth, name.length);

    const row: TableRow = {
      pkg: line.pkg,
      name,
      formattedValues: [],
      formattedTexts: []
    };
    table.rows.push(row);

    for (let i = 0; i < output.properties.length; i++) {
      const property = output.properties[i]!;
      const value = line.metrics[property.name];

      if (value === undefined) {
        // Not every benchmark reports every metric (e.g. a custom b.ReportMetric() one).
        row.formattedValues.push('');
        row.formattedTexts.push('');
        continue;
      }

      const formattedValue = formatRowValue(property.name, value, property.precision, options);
      row.formattedValues.push(formattedValue);
      table.headers[i]!.maxFormattedValueWidth = Math.max(table.headers[i]!.maxFormattedValueWidth, formattedValue.length);

      const formattedText = `${formattedValue} ${table.headers[i]!.name}`;
      row.formattedTexts.push(formattedText);
      table.headers[i]!.maxFormattedTextWidth = Math.max(table.headers[i]!.maxFormattedTextWidth, formattedText.length);
    }
  }

  return table;
}

export function formatMetricName(originalName: string, options?: TableOptions): string {
  if (originalName === 'ns/op' && options?.timeFormat) {
    switch (options.timeFormat) {
      case 'us':
        return '\u03BCs/op';
      case 'ms':
        return 'ms/op';
      case 's':
        return 's/op';
    }
  }

  return originalName;
}

function formatRowValue(originalName: string, value: number, precision: number, options?: TableOptions): string {
  let convertedPrecision = precision;

  if (originalName === 'ns/op' && options?.timeFormat) {
    switch (options.timeFormat) {
      case 'us':
        value /= 1e3;
        convertedPrecision += 3;
        break;
      case 'ms':
        value /= 1e6;
        convertedPrecision += 6;
        break;
      case 's':
        value /= 1e9;
        convertedPrecision += 9;
        break;
    }
  }

  return (+value).toFixed(convertedPrecision);
}

export type StatisticField = 'min' | 'median' | 'max' | 'stdDev';

// Sample values keep the metric precision, but a median can gain a decimal (even sample count) and
// a standard deviation needs a couple of digits to be meaningful.
export function formatStatisticValue(output: Output, stats: MetricStatistics, field: StatisticField, options?: TableOptions): string {
  const property = output.properties.find((p) => p.name === stats.name);
  const base = property?.precision ?? 0;
  const value = stats[field];

  let precision = base;
  if (field === 'median') {
    precision = Math.max(base, detectValuePrecision(value));
  } else if (field === 'stdDev') {
    precision = Math.min(6, base + 2);
  }

  return formatRowValue(stats.name, value, precision, options);
}

export function asText(output: Output, options?: TableOptions): string {
  if (!output) {
    return '';
  }

  let str = '';
  if (!!output.goos) {
    str += `goos: ${output.goos}\n`;
  }
  if (!!output.goarch) {
    str += `goarch: ${output.goarch}\n`;
  }
  if (!!output.pkg) {
    const packages = packageNames(output);
    str += `pkg: ${packages.length > 0 ? packages.join(', ') : output.pkg}\n`;
  }
  if (!!output.cpu) {
    str += `cpu: ${output.cpu}\n`;
  }
  if (str) {
    str += '\n';
  }

  const table = asTable(output, options);

  for (const row of table.rows) {
    str += `${padRight(row.name, table.maxNameWidth)}`;

    for (let i = 0; i < output.properties.length; i++) {
      str += `   ${padLeft(row.formattedTexts[i]!, table.headers[i]!.maxFormattedTextWidth)}`;
    }

    str += '\n';
  }

  return str;
}

export function asMarkdown(output: Output, options?: TableOptions): string {
  if (!output) {
    return '';
  }

  const table = asTable(output, options);

  // Measure table respecting the headers.
  const propertyWidths: number[] = [];
  for (const header of table.headers) {
    const width = Math.max(header.maxFormattedValueWidth, header.name.length);
    propertyWidths.push(width);
  }

  // Header row.
  let str = '';
  str += `| ${padRight('Benchmark', table.maxNameWidth + 2)} |`;

  for (const i in table.headers) {
    str += ` ${padLeft(table.headers[i]!.name, propertyWidths[i]! + 2)} |`;
  }
  str += '\n';

  // Separator row.
  str += `|:${repeatFor('-', table.maxNameWidth + 3)}|`;

  for (const i in table.headers) {
    str += `${repeatFor('-', propertyWidths[i]! + 3)}:|`;
  }
  str += '\n';

  // Table body.
  for (const row of table.rows) {
    const name = '`' + row.name + '`';
    str += `| ${padRight(name, table.maxNameWidth + 2)} |`;

    for (const i in table.headers) {
      const value = row.formattedValues[i] ?? '';
      const text = value === '' ? '' : '`' + value + '`';
      str += ` ${padLeft(text, propertyWidths[i]! + 2)} |`;
    }
    str += '\n';
  }

  return str;
}

export const defaultCvThreshold = 10;

export type SortDirection = 'asc' | 'desc';

export interface AggregateOptions {
  cvThreshold?: number;
  sortBy?: string; // 'name', 'samples', or a metric name
  sortDirection?: SortDirection;
}

export interface MetricStatistics {
  name: string;
  count: number;
  min: number;
  median: number;
  max: number;
  mean: number;
  stdDev: number; // sample standard deviation (n - 1)
  cv: number; // coefficient of variation, percent
}

export interface AggregatedRow {
  pkg: string;
  name: string;
  samples: number;
  metrics: Record<string, MetricStatistics>;
  unstable: boolean;
}

export interface AggregatedTable {
  rows: AggregatedRow[];
  metrics: string[]; // metric names, in the order they first appeared; excludes N
  multiplePackages: boolean;
  cvThreshold: number;
  sortBy: string;
  sortDirection: SortDirection;
}

export function median(values: number[]): number {
  const n = values.length;
  if (n === 0) {
    return NaN;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function computeStatistics(name: string, values: number[]): MetricStatistics {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0]!;
  const max = sorted[n - 1]!;
  const mid = Math.floor(n / 2);
  const med = n % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const variance = n > 1 ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const cv = mean === 0 ? 0 : (stdDev / Math.abs(mean)) * 100;

  return { name, count: n, min, median: med, max, mean, stdDev, cv };
}

export function aggregate(output: Output, options?: AggregateOptions): AggregatedTable {
  const multiplePackages = hasMultiplePackages(output.lines);
  const cvThreshold = options?.cvThreshold !== undefined && Number.isFinite(options.cvThreshold) ? options.cvThreshold : defaultCvThreshold;
  const metrics = output.properties.map((p) => p.name).filter((name) => name !== 'N');

  const groups = new Map<string, Line[]>();
  for (const line of output.lines) {
    const key = `${line.pkg}\u0000${line.name}`;
    const group = groups.get(key);
    if (group) {
      group.push(line);
    } else {
      groups.set(key, [line]);
    }
  }

  const rows: AggregatedRow[] = [];
  for (const lines of groups.values()) {
    const first = lines[0]!;
    const statistics: Record<string, MetricStatistics> = {};

    for (const metricName of metrics) {
      const values = lines.map((line) => line.metrics[metricName]).filter((value): value is number => value !== undefined);
      if (values.length > 0) {
        statistics[metricName] = computeStatistics(metricName, values);
      }
    }

    rows.push({
      pkg: first.pkg,
      name: displayBenchmarkName(first.pkg, first.name, multiplePackages),
      samples: lines.length,
      metrics: statistics,
      unstable: Object.values(statistics).some((stats) => stats.cv > cvThreshold)
    });
  }

  const sortBy = options?.sortBy ?? 'name';
  const sortDirection = options?.sortDirection ?? 'asc';
  sortAggregatedRows(rows, sortBy, sortDirection);

  return { rows, metrics, multiplePackages, cvThreshold, sortBy, sortDirection };
}

function compareNames(a: AggregatedRow, b: AggregatedRow): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function sortAggregatedRows(rows: AggregatedRow[], sortBy: string, sortDirection: SortDirection): void {
  const factor = sortDirection === 'desc' ? -1 : 1;

  rows.sort((a, b) => {
    let result = 0;

    if (sortBy === 'name') {
      result = compareNames(a, b);
    } else if (sortBy === 'samples') {
      result = a.samples - b.samples;
    } else {
      const aValue = a.metrics[sortBy]?.median;
      const bValue = b.metrics[sortBy]?.median;

      // Metrics are not reported by every benchmark; keep rows without the metric at the bottom.
      if (aValue === undefined || bValue === undefined) {
        if (aValue === undefined && bValue === undefined) {
          return compareNames(a, b);
        }
        return aValue === undefined ? 1 : -1;
      }

      result = aValue - bValue;
    }

    return result !== 0 ? result * factor : compareNames(a, b);
  });
}

export interface AggregatedExportOptions extends TableOptions, AggregateOptions {}

function formatAggregatedCell(output: Output, stats: MetricStatistics, options?: AggregatedExportOptions): string {
  const name = formatMetricName(stats.name, options);
  const medianValue = formatStatisticValue(output, stats, 'median', options);
  const min = formatStatisticValue(output, stats, 'min', options);
  const max = formatStatisticValue(output, stats, 'max', options);
  const stdDev = formatStatisticValue(output, stats, 'stdDev', options);
  return `${medianValue} ${name} (min ${min}, max ${max}, \u03C3 ${stdDev}, CV ${stats.cv.toFixed(1)}%)`;
}

export function asAggregatedText(output: Output, options?: AggregatedExportOptions): string {
  if (!output) {
    return '';
  }

  const aggregated = aggregate(output, options);
  const headerNames = aggregated.metrics.map((name) => formatMetricName(name, options));
  const nameWidth = Math.max('Benchmark'.length, ...aggregated.rows.map((row) => row.name.length));
  const samplesWidth = Math.max('n'.length, ...aggregated.rows.map((row) => `${row.samples}`.length));
  const metricWidths = headerNames.map((header, i) =>
    Math.max(
      header.length,
      ...aggregated.rows.map((row) =>
        row.metrics[aggregated.metrics[i]!] ? formatAggregatedCell(output, row.metrics[aggregated.metrics[i]!]!, options).length : 0
      )
    )
  );

  let str = `${padRight('Benchmark', nameWidth)}   ${padLeft('n', samplesWidth)}`;
  for (let i = 0; i < headerNames.length; i++) {
    str += `   ${padLeft(headerNames[i]!, metricWidths[i]!)}`;
  }
  str += '\n';

  for (const row of aggregated.rows) {
    str += `${padRight(row.name, nameWidth)}   ${padLeft(`${row.samples}`, samplesWidth)}`;
    for (let i = 0; i < aggregated.metrics.length; i++) {
      const stats = row.metrics[aggregated.metrics[i]!];
      const cell = stats ? formatAggregatedCell(output, stats, options) : '';
      str += `   ${padLeft(cell, metricWidths[i]!)}`;
    }
    str += '\n';
  }

  return str;
}

export function asAggregatedMarkdown(output: Output, options?: AggregatedExportOptions): string {
  if (!output) {
    return '';
  }

  const aggregated = aggregate(output, options);
  const headerNames = aggregated.metrics.map((name) => formatMetricName(name, options));
  const nameWidth = Math.max('Benchmark'.length, ...aggregated.rows.map((row) => row.name.length + 2));
  const samplesWidth = Math.max('n'.length, ...aggregated.rows.map((row) => `${row.samples}`.length));
  const metricWidths = headerNames.map((header, i) =>
    Math.max(
      header.length,
      ...aggregated.rows.map((row) => {
        const stats = row.metrics[aggregated.metrics[i]!];
        return stats ? formatAggregatedCell(output, stats, options).length : 0;
      })
    )
  );

  let str = `| ${padRight('Benchmark', nameWidth)} | ${padLeft('n', samplesWidth)} |`;
  for (let i = 0; i < headerNames.length; i++) {
    str += ` ${padLeft(headerNames[i]!, metricWidths[i]!)} |`;
  }
  str += '\n';

  str += `|:${repeatFor('-', nameWidth)}|${repeatFor('-', samplesWidth + 1)}:|`;
  for (const width of metricWidths) {
    str += `${repeatFor('-', width + 1)}:|`;
  }
  str += '\n';

  for (const row of aggregated.rows) {
    str += `| ${padRight('`' + row.name + '`', nameWidth)} | ${padLeft(`${row.samples}`, samplesWidth)} |`;
    for (let i = 0; i < aggregated.metrics.length; i++) {
      const stats = row.metrics[aggregated.metrics[i]!];
      const cell = stats ? formatAggregatedCell(output, stats, options) : '';
      str += ` ${padLeft(cell, metricWidths[i]!)} |`;
    }
    str += '\n';
  }

  return str;
}

export function wrapIntoComments(str: string): string {
  let result = '';

  const lines = str.trim().split('\n');

  for (const i in lines) {
    const line = lines[i];
    if (+i > 0) {
      result += '\n';
    }

    if (!line!.match(/^\s*$/)) {
      result += `// ${line}`;
    } else {
      result += '//';
    }
  }
  return result;
}

export function padLeft(s: string, n: number): string {
  for (; s.length < n;) {
    s = ' ' + s;
  }
  return s;
}

export function padRight(s: string, n: number): string {
  for (; s.length < n;) {
    s = s + ' ';
  }
  return s;
}

function repeatFor(s: string, n: number): string {
  let r = '';
  for (; r.length < n;) {
    r += s;
  }
  return r;
}
