import { describe, it, expect } from 'vitest';
import { summarize, formatNumber, describeErrorRate, describeLatency } from './telemetry.js';

describe('summaries and words', () => {
  it('summarizes series', () => {
    expect(summarize([{ v: 2 }, { v: 4 }, { v: 6 }])).toEqual({ last: 6, min: 2, max: 6, avg: 4, change: 2 });
    expect(summarize([])).toEqual({ last: null, min: null, max: null, avg: null, change: null });
  });
  it.each([[12, {}, '12'], [1.234, { decimals: 1 }, '1.2'], [12500, {}, '12.5k'], [2_500_000, {}, '2.5M'], [null, {}, '—'], [5, { suffix: '%' }, '5%']])(
    'formatNumber(%s)', (v, o, out) => expect(formatNumber(v, o)).toBe(out));
  it('describes error rates and latency in plain words', () => {
    expect(describeErrorRate(0.2)).toBe('Almost every request works');
    expect(describeErrorRate(3)).toBe('A few requests are failing');
    expect(describeErrorRate(20)).toBe('Many requests are failing');
    expect(describeErrorRate(null)).toBe('No data yet');
    expect(describeLatency(120)).toBe('Fast');
    expect(describeLatency(600)).toBe('A bit slow');
    expect(describeLatency(4000)).toBe('Very slow');
    expect(describeLatency(undefined)).toBe('No data yet');
  });
});
