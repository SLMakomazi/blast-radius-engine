// Turns measurements into numbers and words anyone can read. Holds no data of its own.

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
