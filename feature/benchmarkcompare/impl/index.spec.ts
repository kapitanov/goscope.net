import { describe, expect, test } from '@jest/globals';
import {
  exampleOld,
  exampleNew,
  parse,
  compare,
  summarize,
  mannWhitneyPValue,
  formatDelta,
  renderTable,
  asText,
  asMarkdown,
  Comparison,
  ComparisonCell
} from './index';

function cell(comparison: Comparison, name: string, columnName: string): ComparisonCell {
  const column = comparison.columns.findIndex((c) => c.name === columnName);
  const row = comparison.rows.find((r) => r.name === name);
  const found = row?.cells[column];
  if (!found) {
    throw new Error(`No cell found for ${name}/${columnName}`);
  }
  return found;
}

describe('benchmarkcompare/parse', () => {
  test('should parse built-in examples', () => {
    const old = parse(exampleOld);
    const updated = parse(exampleNew);

    expect(old.goos).toStrictEqual('linux');
    expect(old.goarch).toStrictEqual('amd64');
    expect(old.lines).toHaveLength(20);
    expect(updated.lines).toHaveLength(20);
  });
});

describe('benchmarkcompare/summarize', () => {
  test('should compute the median for an odd-sized sample', () => {
    expect(summarize([3, 1, 2]).center).toStrictEqual(2);
  });

  test('should compute the median for an even-sized sample', () => {
    expect(summarize([1, 2, 3, 4]).center).toStrictEqual(2.5);
  });
});

describe('benchmarkcompare/mannWhitneyPValue', () => {
  test('should return 1 for identical samples', () => {
    expect(mannWhitneyPValue([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 6);
  });

  test('should return a small p-value for clearly separated samples', () => {
    const p = mannWhitneyPValue([1, 2, 3, 4, 5], [101, 102, 103, 104, 105]);
    expect(p).toBeLessThan(0.02);
  });

  test('should return 1 when either sample is empty', () => {
    expect(mannWhitneyPValue([], [1, 2, 3])).toStrictEqual(1);
  });
});

describe('benchmarkcompare/compare', () => {
  const comparison = compare(parse(exampleOld), parse(exampleNew));

  test('should list every benchmark as a row', () => {
    expect(comparison.rows.map((r) => r.name)).toStrictEqual(['BenchmarkEncode/format=json-48', 'BenchmarkEncode/format=gob-48']);
  });

  test('should compare duration, allocation, and the custom metric, but not the raw iteration count', () => {
    expect(comparison.columns.map((c) => c.name).sort()).toStrictEqual(['B/op', 'allocs/op', 'encoded_bytes/op', 'ns/op'].sort());
  });

  test('should detect a significant improvement for the json benchmark duration', () => {
    const jsonCell = cell(comparison, 'BenchmarkEncode/format=json-48', 'ns/op');

    expect(jsonCell.old?.center).toStrictEqual(1718);
    expect(jsonCell.new?.center).toStrictEqual(1422.5);
    expect(jsonCell.deltaPercent).toBeLessThan(0);
    expect(jsonCell.pValue).toBeLessThan(0.001);
    expect(jsonCell.significant).toBe(true);
  });

  test('should not report a significant duration change for the gob benchmark', () => {
    const gobCell = cell(comparison, 'BenchmarkEncode/format=gob-48', 'ns/op');

    expect(gobCell.pValue).toBeGreaterThan(0.05);
    expect(gobCell.significant).toBe(false);
  });

  test('should detect a significant improvement in allocated bytes for the json benchmark', () => {
    const jsonCell = cell(comparison, 'BenchmarkEncode/format=json-48', 'B/op');

    expect(jsonCell.deltaPercent).toBeLessThan(0);
    expect(jsonCell.significant).toBe(true);
  });

  test('should not report a significant allocation count change (it never varies run to run)', () => {
    const jsonCell = cell(comparison, 'BenchmarkEncode/format=json-48', 'allocs/op');
    const gobCell = cell(comparison, 'BenchmarkEncode/format=gob-48', 'allocs/op');

    expect(jsonCell.significant).toBe(false);
    expect(gobCell.significant).toBe(false);
  });

  test('should not report a significant change for a metric the change never touched', () => {
    const jsonCell = cell(comparison, 'BenchmarkEncode/format=json-48', 'encoded_bytes/op');
    const gobCell = cell(comparison, 'BenchmarkEncode/format=gob-48', 'encoded_bytes/op');

    expect(jsonCell.significant).toBe(false);
    expect(gobCell.significant).toBe(false);
  });

  test('should drop a metric only reported on one side', () => {
    const oldOutput = parse(`${exampleOld}\nBenchmarkOnlyOld-8   1000   1 ns/op   1 only_old_metric`);
    const newOutput = parse(`${exampleNew}\nBenchmarkOnlyNew-8   1000   1 ns/op   1 only_new_metric`);

    const asymmetric = compare(oldOutput, newOutput);

    expect(asymmetric.columns.map((c) => c.name)).not.toContain('only_old_metric');
    expect(asymmetric.columns.map((c) => c.name)).not.toContain('only_new_metric');
  });

  test('should keep one-sided benchmarks with an explicit status', () => {
    const oldOutput = parse(`${exampleOld}\nBenchmarkOnlyOld-8   1000   1 ns/op`);
    const newOutput = parse(`${exampleNew}\nBenchmarkOnlyNew-8   1000   1 ns/op`);

    const asymmetric = compare(oldOutput, newOutput);

    expect(asymmetric.rows.find((r) => r.name === 'BenchmarkOnlyOld-8')?.status).toStrictEqual('removed');
    expect(asymmetric.rows.find((r) => r.name === 'BenchmarkOnlyNew-8')?.status).toStrictEqual('added');
    expect(asymmetric.rows.filter((r) => r.status === 'compared')).toHaveLength(2);
  });
});

describe('benchmarkcompare/zero baseline', () => {
  function samples(name: string, metrics: string, count = 5): string {
    return Array.from({ length: count }, (_, i) => `${name}  ${100 * (i + 1)}  ${metrics}`).join('\n');
  }

  test('should report 0 -> 8 B/op as an unbounded regression instead of n/a', () => {
    const comparison = compare(
      parse(samples('BenchmarkAlloc-8', '10 ns/op   0 B/op   0 allocs/op')),
      parse(samples('BenchmarkAlloc-8', '10 ns/op   8 B/op   1 allocs/op'))
    );

    const bytesCell = cell(comparison, 'BenchmarkAlloc-8', 'B/op');
    expect(bytesCell.old?.center).toStrictEqual(0);
    expect(bytesCell.new?.center).toStrictEqual(8);
    expect(bytesCell.deltaPercent).toStrictEqual(Number.POSITIVE_INFINITY);
    expect(bytesCell.pValue).toBeLessThan(0.05);
    expect(bytesCell.significant).toBe(true);
    expect(formatDelta(bytesCell)).toStrictEqual('+∞%');

    const allocsCell = cell(comparison, 'BenchmarkAlloc-8', 'allocs/op');
    expect(allocsCell.deltaPercent).toStrictEqual(Number.POSITIVE_INFINITY);
    expect(allocsCell.significant).toBe(true);
    expect(formatDelta(allocsCell)).toStrictEqual('+∞%');
  });

  test('should report 8 -> 0 B/op as a full improvement instead of n/a', () => {
    const comparison = compare(parse(samples('BenchmarkFree-8', '10 ns/op   8 B/op')), parse(samples('BenchmarkFree-8', '10 ns/op   0 B/op')));

    const cellValue = cell(comparison, 'BenchmarkFree-8', 'B/op');
    expect(cellValue.old?.center).toStrictEqual(8);
    expect(cellValue.new?.center).toStrictEqual(0);
    expect(cellValue.deltaPercent).toStrictEqual(-100);
    expect(cellValue.significant).toBe(true);
    expect(formatDelta(cellValue)).toStrictEqual('-100.00%');
  });

  test('should keep 0 -> 0 as an unchanged metric', () => {
    const comparison = compare(parse(samples('BenchmarkZero-8', '10 ns/op   0 B/op')), parse(samples('BenchmarkZero-8', '10 ns/op   0 B/op')));

    const cellValue = cell(comparison, 'BenchmarkZero-8', 'B/op');
    expect(cellValue.deltaPercent).toStrictEqual(0);
    expect(cellValue.significant).toBe(false);
    expect(formatDelta(cellValue)).toStrictEqual('~');
  });
});

describe('benchmarkcompare/multi-package', () => {
  test('should not mix same-named benchmarks from different packages', () => {
    const oldOutput = parse(`pkg: example.com/a
BenchmarkFoo-8  1000  100 ns/op
ok  example.com/a  0.1s
pkg: example.com/b
BenchmarkFoo-8  1000  200 ns/op
ok  example.com/b  0.1s`);
    const newOutput = parse(`pkg: example.com/a
BenchmarkFoo-8  1000  110 ns/op
ok  example.com/a  0.1s
pkg: example.com/b
BenchmarkFoo-8  1000  400 ns/op
ok  example.com/b  0.1s`);

    const comparison = compare(oldOutput, newOutput);

    expect(comparison.rows.map((row) => row.name)).toStrictEqual(['example.com/a/BenchmarkFoo-8', 'example.com/b/BenchmarkFoo-8']);
    expect(cell(comparison, 'example.com/a/BenchmarkFoo-8', 'ns/op').deltaPercent).toBeCloseTo(10, 10);
    expect(cell(comparison, 'example.com/b/BenchmarkFoo-8', 'ns/op').deltaPercent).toBeCloseTo(100, 10);
  });

  test('should align heterogeneous metrics by name', () => {
    const oldOutput = parse(`pkg: example.com/x
BenchmarkA  1000  100 ns/op  10 B/op
BenchmarkB  1000  200 ns/op  20 items/op`);
    const newOutput = parse(`pkg: example.com/x
BenchmarkA  1000  100 ns/op  20 items/op
BenchmarkB  1000  200 ns/op  40 items/op`);

    const comparison = compare(oldOutput, newOutput);

    expect(comparison.columns.map((column) => column.name)).toStrictEqual(['ns/op', 'items/op']);

    const aRow = comparison.rows.find((row) => row.name === 'BenchmarkA')!;
    const itemsPerOp = comparison.columns.findIndex((column) => column.name === 'items/op');
    expect(aRow.cells[itemsPerOp]).toStrictEqual(null);

    expect(cell(comparison, 'BenchmarkB', 'items/op').deltaPercent).toBeCloseTo(100, 10);
  });
});

describe('benchmarkcompare/changed benchmark set', () => {
  const oldOutput = parse(`pkg: example.com/x
BenchmarkGone-8  1000  1 ns/op
BenchmarkSame-8  1000  10 ns/op`);
  const newOutput = parse(`pkg: example.com/x
BenchmarkNew-8  1000  2 ns/op
BenchmarkSame-8  1000  12 ns/op`);
  const comparison = compare(oldOutput, newOutput);

  test('should keep removed, common, and added benchmarks with statuses', () => {
    expect(comparison.rows.map((row) => [row.name, row.status])).toStrictEqual([
      ['BenchmarkGone-8', 'removed'],
      ['BenchmarkSame-8', 'compared'],
      ['BenchmarkNew-8', 'added']
    ]);
  });

  test('should show the status column only when the benchmark set changed', () => {
    const table = renderTable(comparison);

    expect(table.hasStatus).toBe(true);
    expect(table.headers).toStrictEqual(['Benchmark', 'Status', 'sec/op']);
    expect(table.rows.map((row) => [row.name, row.status])).toStrictEqual([
      ['BenchmarkGone-8', 'removed'],
      ['BenchmarkSame-8', ''],
      ['BenchmarkNew-8', 'added']
    ]);

    const unchanged = compare(parse(exampleOld), parse(exampleNew));
    expect(renderTable(unchanged).hasStatus).toBe(false);
  });

  test('should include added and removed benchmarks in text and markdown exports', () => {
    const text = asText(comparison);
    const markdown = asMarkdown(comparison);

    for (const output of [text, markdown]) {
      expect(output).toContain('BenchmarkGone-8');
      expect(output).toContain('BenchmarkNew-8');
      expect(output).toContain('removed');
      expect(output).toContain('added');
    }
    expect(markdown).toMatch(/\|\s*Benchmark\s*\|\s*Status\s*\|\s*sec\/op\s*\|/);
  });
});

describe('benchmarkcompare/formatting', () => {
  const comparison = compare(parse(exampleOld), parse(exampleNew));

  test('should format a significant delta with a sign and two decimals', () => {
    const jsonCell = cell(comparison, 'BenchmarkEncode/format=json-48', 'ns/op');
    expect(formatDelta(jsonCell)).toMatch(/^-\d+\.\d{2}%$/);
  });

  test('should format a non-significant delta as "~"', () => {
    const gobCell = cell(comparison, 'BenchmarkEncode/format=gob-48', 'ns/op');
    expect(formatDelta(gobCell)).toStrictEqual('~');
  });
});

describe('benchmarkcompare/export', () => {
  const comparison = compare(parse(exampleOld), parse(exampleNew));

  test('asText should render a single table with one column per metric, comparison result only', () => {
    const text = asText(comparison);
    const lines = text.split('\n');

    expect(lines[0]).toMatch(/Benchmark.*sec\/op.*encoded_bytes\/op.*B\/op.*allocs\/op/);
    expect(text).toContain('BenchmarkEncode/format=json-48');
    expect(text).toContain('-17.20%');
    expect(text).not.toContain('geomean');
    expect(text).not.toContain('p=');
    expect(text).not.toContain('n=10');
    expect(text).not.toContain('old sec/op');
    expect(text).not.toContain('### ');
  });

  test('asMarkdown should render a single GitHub-flavored table, comparison result only', () => {
    const markdown = asMarkdown(comparison);

    expect(markdown).toMatch(/\|\s*Benchmark\s*\|\s*sec\/op\s*\|\s*encoded_bytes\/op\s*\|\s*B\/op\s*\|\s*allocs\/op\s*\|/);
    expect(markdown).toContain('`BenchmarkEncode/format=json-48`');
    expect(markdown).not.toContain('geomean');
    expect(markdown).not.toContain('p=');
    expect(markdown).not.toContain('### ');
  });
});
