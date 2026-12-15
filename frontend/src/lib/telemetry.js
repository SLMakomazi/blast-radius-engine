// Sample telemetry until the engine exposes a telemetry endpoint. Deterministic so tests and screenshots are stable.

export function seededRandom(seed = 'seed') {
  let h = 1779033703 ^ String(seed).length;
  for (const ch of String(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/**
 * Builds `points` samples ending at `now`, one per `stepMs`.
 * When `troubleFrom` (0–1) is set, the last part of the series shows an outage pattern.
 */
export function sampleSeries({ seed, points = 30, now = Date.now(), stepMs = 60000, base = 100, noise = 0.12, troubleFrom = null, troubleFactor = 1 }) {
  const rand = seededRandom(seed);
  return Array.from({ length: points }, (_, i) => {
    const wave = 1 + 0.08 * Math.sin(i / 4);
    const trouble = troubleFrom !== null && i / (points - 1) >= troubleFrom ? troubleFactor : 1;
    const value = Math.max(0, base * wave * trouble * (1 + (rand() - 0.5) * 2 * noise));
    return { t: now - (points - 1 - i) * stepMs, v: Math.round(value * 100) / 100 };
  });
}

/** The three charts every non-technical viewer can read: how busy, how many failures, how fast. */
export function systemTelemetry({ seed = 'system', troubled = false, now = Date.now() } = {}) {
  const trouble = troubled ? 0.75 : null;
  return {
    traffic: sampleSeries({ seed: `${seed}-traffic`, base: 1240, now, troubleFrom: trouble, troubleFactor: 0.62 }),
    errors: sampleSeries({ seed: `${seed}-errors`, base: 0.6, noise: 0.5, now, troubleFrom: trouble, troubleFactor: 14 }),
    latency: sampleSeries({ seed: `${seed}-latency`, base: 180, noise: 0.15, now, troubleFrom: trouble, troubleFactor: 4.2 }),
  };
}

export function summarize(series) {
  if (!series?.length) return { last: null, min: null, max: null, avg: null, change: null };
  const values = series.map(p => p.v);
  const last = values.at(-1), first = values[0];
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return {
    last, min: Math.min(...values), max: Math.max(...values), avg,
    change: first ? (last - first) / first : null,
  };
}

export function formatNumber(value, { decimals = 0, suffix = '' } = {}) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M${suffix}`;
  if (abs >= 1e4) return `${(value / 1e3).toFixed(1)}k${suffix}`;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}${suffix}`;
}

/** Turns an error percentage into words. */
export function describeErrorRate(percent) {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return 'No data yet';
  if (percent < 1) return 'Almost every request works';
  if (percent < 5) return 'A few requests are failing';
  return 'Many requests are failing';
}

/** Turns a response time into words. */
export function describeLatency(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'No data yet';
  if (ms < 300) return 'Fast';
  if (ms < 1000) return 'A bit slow';
  return 'Very slow';
}
