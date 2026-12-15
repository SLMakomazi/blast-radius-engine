import { describe, it, expect } from 'vitest';
import { seededRandom, sampleSeries, systemTelemetry, summarize, formatNumber, describeErrorRate, describeLatency } from './telemetry.js';

describe('seededRandom', () => {
  it('is deterministic per seed and stays in [0,1)', () => {
    const a = seededRandom('x'), b = seededRandom('x'), c = seededRandom('y');
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(c()).not.toBe(sa[0]);
    sa.forEach(v => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); });
  });
});

describe('sampleSeries', () => {
  it('ends at now with one point per step', () => {
    const s = sampleSeries({ seed: 's', points: 5, now: 1_000_000, stepMs: 1000 });
    expect(s.map(p => p.t)).toEqual([996000, 997000, 998000, 999000, 1000000]);
    s.forEach(p => expect(p.v).toBeGreaterThanOrEqual(0));
  });
  it('applies the trouble factor to the tail only', () => {
    const calm = sampleSeries({ seed: 't', points: 10, noise: 0, base: 10 });
    const bad = sampleSeries({ seed: 't', points: 10, noise: 0, base: 10, troubleFrom: 0.8, troubleFactor: 10 });
    expect(bad[0].v).toBe(calm[0].v);
    expect(bad.at(-1).v).toBeCloseTo(calm.at(-1).v * 10, 1);
  });
  it('systemTelemetry shows more failures when troubled', () => {
    const calm = summarize(systemTelemetry({ now: 0 }).errors).last;
    const bad = summarize(systemTelemetry({ now: 0, troubled: true }).errors).last;
    expect(bad).toBeGreaterThan(calm * 5);
  });
});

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
