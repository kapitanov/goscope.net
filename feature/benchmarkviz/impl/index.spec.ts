import { describe, expect, test } from '@jest/globals';
import {
  example,
  parse,
  Output,
  Line,
  detectValuePrecision,
  asTable,
  asText,
  asMarkdown,
  wrapIntoComments,
  aggregate,
  asAggregatedText,
  asAggregatedMarkdown,
  packageNames
} from './index';

describe('benchmark/parser', () => {
  test('should parse built-in example', () => {
    const result = parse(example);

    const expected: Output = {
      goos: 'darwin',
      goarch: 'arm64',
      pkg: 'goscope.net/pprof/go-examples/benchmark',
      cpu: 'Apple M2',
      properties: [
        { name: 'N', precision: 0 },
        { name: 'ns/op', precision: 1 },
        { name: 'NumCPU', precision: 0 },
        { name: 'items/count', precision: 0 },
        { name: 'B/op', precision: 0 },
        { name: 'allocs/op', precision: 0 }
      ],
      lines: [] as Line[],
      warnings: []
    };

    expected.lines.push({
      pkg: 'goscope.net/pprof/go-examples/benchmark',
      name: 'BenchmarkSearch/LinearSearch',
      metrics: { N: 7306, 'ns/op': 215740, NumCPU: 8.0, 'items/count': 1000000, 'B/op': 0, 'allocs/op': 0 }
    });

    expected.lines.push({
      pkg: 'goscope.net/pprof/go-examples/benchmark',
      name: 'BenchmarkSearch/BinarySearch',
      metrics: { N: 7995318, 'ns/op': 149.5, NumCPU: 8.0, 'items/count': 1000000, 'B/op': 0, 'allocs/op': 0 }
    });
    expected.lines.push({
      pkg: 'goscope.net/pprof/go-examples/benchmark',
      name: 'BenchmarkSearch/JumpSearch',
      metrics: { N: 1542253, 'ns/op': 931.4, NumCPU: 8.0, 'items/count': 1000000, 'B/op': 0, 'allocs/op': 0 }
    });

    expect(result).toStrictEqual(expected);
  });

  test('should not parse empty string', () => {
    expect(() => parse('')).toThrow();
  });

  test('should keep metrics reported by only some benchmarks under their own names', () => {
    const output = parse(`BenchmarkA  100  10 B/op
BenchmarkB  100  20 ns/op`);

    expect(output.lines[0]!.metrics).toStrictEqual({ N: 100, 'B/op': 10 });
    expect(output.lines[1]!.metrics).toStrictEqual({ N: 100, 'ns/op': 20 });

    const table = asTable(output);
    const bPerOp = table.headers.findIndex((header) => header.name === 'B/op');
    const nsPerOp = table.headers.findIndex((header) => header.name === 'ns/op');

    expect(table.rows[0]!.formattedValues[bPerOp]).toStrictEqual('10');
    expect(table.rows[0]!.formattedValues[nsPerOp]).toStrictEqual('');
    expect(table.rows[1]!.formattedValues[bPerOp]).toStrictEqual('');
    expect(table.rows[1]!.formattedValues[nsPerOp]).toStrictEqual('20');
  });

  test('should normalize CRLF and CR line endings', () => {
    const expected = parse(example);

    expect(parse(example.replace(/\n/g, '\r\n'))).toStrictEqual(expected);
    expect(parse(example.replace(/\n/g, '\r'))).toStrictEqual(expected);
  });

  test('should track packages and keep same-named benchmarks apart', () => {
    const output = parse(`pkg: example.com/a
BenchmarkSame-8  100  10 ns/op
ok  example.com/a  0.1s
pkg: example.com/b
BenchmarkSame-8  100  20 ns/op
ok  example.com/b  0.1s`);

    expect(output.lines.map((line) => line.pkg)).toStrictEqual(['example.com/a', 'example.com/b']);
    expect(packageNames(output)).toStrictEqual(['example.com/a', 'example.com/b']);

    const table = asTable(output);
    expect(table.multiplePackages).toStrictEqual(true);
    expect(table.rows.map((row) => row.name)).toStrictEqual(['example.com/a/BenchmarkSame-8', 'example.com/b/BenchmarkSame-8']);
  });

  test('should collect unknown lines as warnings instead of discarding recognized benchmarks', () => {
    const output = parse(`go: downloading example.com/x v1.0.0
testing: warning: no tests to run
--- FAIL: BenchmarkBroken
BenchmarkA  100  10 ns/op
PASS
ok  example.com/a  0.1s`);

    expect(output.lines).toHaveLength(1);
    expect(output.lines[0]!.name).toStrictEqual('BenchmarkA');
    expect(output.warnings).toStrictEqual([
      'At line 1: go: downloading example.com/x v1.0.0',
      'At line 2: testing: warning: no tests to run',
      'At line 3: --- FAIL: BenchmarkBroken'
    ]);
  });

  test('should throw when no benchmark rows were recognized', () => {
    expect(() => parse('go: downloading example.com/x v1.0.0')).toThrow(/No benchmark results found/);
  });
});

describe('benchmark/detectValuePrecision', () => {
  test('should detect value precision "0"', () => {
    expect(detectValuePrecision(0)).toStrictEqual(0);
  });
  test('should detect value precision "0.0"', () => {
    expect(detectValuePrecision(0.0)).toStrictEqual(0);
  });
  test('should detect value precision "0.1"', () => {
    expect(detectValuePrecision(0.1)).toStrictEqual(1);
  });
  test('should detect value precision "0.01"', () => {
    expect(detectValuePrecision(0.01)).toStrictEqual(2);
  });
});

describe('benchmark/asText', () => {
  test('should format built-in example', () => {
    const result = asText(parse(example));

    const expected = `goos: darwin
goarch: arm64
pkg: goscope.net/pprof/go-examples/benchmark
cpu: Apple M2

BenchmarkSearch/LinearSearch      7306 N   215740.0 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
BenchmarkSearch/BinarySearch   7995318 N      149.5 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
BenchmarkSearch/JumpSearch     1542253 N      931.4 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
`;

    expect(result).toStrictEqual(expected);
  });
});

describe('benchmark/asMarkdown', () => {
  test('should format built-in example', () => {
    const result = asMarkdown(parse(example));

    const expected =
      '| Benchmark                      |         N |      ns/op |   NumCPU |   items/count |   B/op |   allocs/op |\n' +
      '|:-------------------------------|----------:|-----------:|---------:|--------------:|-------:|------------:|\n' +
      '| `BenchmarkSearch/LinearSearch` |    `7306` | `215740.0` |      `8` |     `1000000` |    `0` |         `0` |\n' +
      '| `BenchmarkSearch/BinarySearch` | `7995318` |    `149.5` |      `8` |     `1000000` |    `0` |         `0` |\n' +
      '| `BenchmarkSearch/JumpSearch`   | `1542253` |    `931.4` |      `8` |     `1000000` |    `0` |         `0` |\n';

    expect(result).toStrictEqual(expected);
  });
});

describe('benchmark/wrapIntoComments', () => {
  test('should wrap each line in C-style comments', () => {
    const input = `goos: darwin
goarch: arm64
pkg: goscope.net/pprof/go-examples/benchmark
cpu: Apple M2

BenchmarkSearch/LinearSearch      7406 N   215740.0 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
BenchmarkSearch/BinarySearch   7995318 N      149.5 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
BenchmarkSearch/JumpSearch     1542253 N      931.4 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
`;
    const result = wrapIntoComments(input);

    const expected = `// goos: darwin
// goarch: arm64
// pkg: goscope.net/pprof/go-examples/benchmark
// cpu: Apple M2
//
// BenchmarkSearch/LinearSearch      7406 N   215740.0 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
// BenchmarkSearch/BinarySearch   7995318 N      149.5 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op
// BenchmarkSearch/JumpSearch     1542253 N      931.4 ns/op   8 NumCPU   1000000 items/count   0 B/op   0 allocs/op`;
    expect(result).toStrictEqual(expected);
  });
});

describe('benchmark/time format', () => {
  test('keeps the converted value instead of rounding it to zero', () => {
    const output = parse('BenchmarkA  3  149.5 ns/op\nBenchmarkB  3  930000 ns/op\n');

    expect(asTable(output, { timeFormat: 'us' }).rows.map((row) => row.formattedValues[1])).toEqual(['0.1495', '930.0000']);
    expect(asTable(output, { timeFormat: 'ms' }).rows.map((row) => row.formattedValues[1])).toEqual(['0.0001495', '0.9300000']);
    expect(asTable(output, { timeFormat: 's' }).rows.map((row) => row.formattedValues[1])).toEqual(['0.0000001495', '0.0009300000']);
  });
});

describe('benchmark/aggregate', () => {
  const repeated = parse(
    ['pkg: example.com/repeat', ...Array.from({ length: 10 }, (_, i) => `BenchmarkRepeat-8  1000  ${100 + i} ns/op  10 B/op`)].join('\n')
  );

  test('should collapse repeated runs into one row per (package, benchmark)', () => {
    const table = aggregate(repeated);

    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]!.name).toStrictEqual('BenchmarkRepeat-8');
    expect(table.rows[0]!.samples).toStrictEqual(10);
    expect(table.rows[0]!.metrics['ns/op']).toMatchObject({
      count: 10,
      min: 100,
      median: 104.5,
      max: 109
    });
    expect(table.rows[0]!.metrics['ns/op']!.stdDev).toBeCloseTo(Math.sqrt(82.5 / 9), 10);
    expect(table.rows[0]!.metrics['B/op']).toMatchObject({ count: 10, min: 10, median: 10, max: 10, stdDev: 0, cv: 0 });
    expect(table.rows[0]!.metrics.N).toBeUndefined();
  });

  test('should keep raw rows for the raw view', () => {
    expect(asTable(repeated).rows).toHaveLength(10);
  });

  test('should flag a benchmark whose coefficient of variation exceeds the threshold', () => {
    expect(aggregate(repeated, { cvThreshold: 1 }).rows[0]!.unstable).toStrictEqual(true);
    expect(aggregate(repeated, { cvThreshold: 10 }).rows[0]!.unstable).toStrictEqual(false);
  });

  test('should sort by name, samples, and any metric', () => {
    const output = parse(`pkg: example.com/sort
BenchmarkSlow-8  1000  100 ns/op
BenchmarkSlow-8  1000  102 ns/op
BenchmarkFast-8  1000  10 ns/op
BenchmarkFast-8  1000  12 ns/op
BenchmarkNoMetric-8  1000  50 B/op
BenchmarkNoMetric-8  1000  50 B/op`);

    expect(aggregate(output).rows.map((row) => row.name)).toStrictEqual(['BenchmarkFast-8', 'BenchmarkNoMetric-8', 'BenchmarkSlow-8']);
    expect(aggregate(output, { sortBy: 'ns/op' }).rows.map((row) => row.name)).toStrictEqual([
      'BenchmarkFast-8',
      'BenchmarkSlow-8',
      'BenchmarkNoMetric-8'
    ]);
    expect(aggregate(output, { sortBy: 'ns/op', sortDirection: 'desc' }).rows.map((row) => row.name)).toStrictEqual([
      'BenchmarkSlow-8',
      'BenchmarkFast-8',
      'BenchmarkNoMetric-8'
    ]);
    expect(aggregate(output, { sortBy: 'samples', sortDirection: 'desc' }).rows.map((row) => row.name)).toStrictEqual([
      'BenchmarkFast-8',
      'BenchmarkNoMetric-8',
      'BenchmarkSlow-8'
    ]);
  });

  test('should group same-named benchmarks from different packages separately', () => {
    const output = parse(`pkg: example.com/a
BenchmarkSame-8  1000  10 ns/op
pkg: example.com/b
BenchmarkSame-8  1000  20 ns/op`);

    const table = aggregate(output);
    expect(table.rows.map((row) => row.name)).toStrictEqual(['example.com/a/BenchmarkSame-8', 'example.com/b/BenchmarkSame-8']);
    expect(table.rows.map((row) => row.metrics['ns/op']!.median)).toStrictEqual([10, 20]);
  });

  test('should export the aggregated table with all statistics', () => {
    const text = asAggregatedText(repeated);
    expect(text).toMatch(/BenchmarkRepeat-8\s+10\s+104\.5 ns\/op \(min 100, max 109, \u03C3 3\.03, CV 2\.9%\)/);

    const markdown = asAggregatedMarkdown(repeated);
    expect(markdown).toContain('| `BenchmarkRepeat-8` | 10 |');
    expect(markdown).toContain('CV 2.9%');
  });
});
