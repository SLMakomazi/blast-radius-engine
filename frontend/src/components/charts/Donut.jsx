import React from 'react';

/** segments: [{ key, label, value, tone }] */
export function donutArcs(segments, gap = 0.012) {
  const total = segments.reduce((n, s) => n + Math.max(0, s.value), 0);
  if (!total) return [];
  let start = 0;
  return segments.filter(s => s.value > 0).map(s => {
    const share = s.value / total;
    const arc = { ...s, share, start: start + (share < 1 ? gap / 2 : 0), end: start + share - (share < 1 ? gap / 2 : 0) };
    start += share;
    return arc;
  });
}

function point(fraction, r) {
  const a = fraction * 2 * Math.PI - Math.PI / 2;
  return [60 + r * Math.cos(a), 60 + r * Math.sin(a)];
}

export function Donut({ segments, centerValue, centerLabel, title }) {
  const arcs = donutArcs(segments);
  const description = segments.map(s => `${s.label}: ${s.value}`).join(', ');
  return <figure className="donut" role="img" aria-label={`${title}. ${description}`}>
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="46" className="donut-track" />
      {arcs.map(a => {
        if (a.share >= 0.999) return <circle key={a.key} cx="60" cy="60" r="46" className={`donut-seg tone-${a.tone}`} />;
        const [x1, y1] = point(a.start, 46), [x2, y2] = point(a.end, 46);
        return <path key={a.key} className={`donut-seg tone-${a.tone}`} d={`M ${x1} ${y1} A 46 46 0 ${a.end - a.start > 0.5 ? 1 : 0} 1 ${x2} ${y2}`} />;
      })}
      <text x="60" y="60" textAnchor="middle" className="donut-value">{centerValue}</text>
      <text x="60" y="76" textAnchor="middle" className="donut-label">{centerLabel}</text>
    </svg>
    <ul className="legend">{segments.map(s => <li key={s.key}><i className={`tone-${s.tone}`} />{s.label}<b>{s.value}</b></li>)}</ul>
  </figure>;
}
