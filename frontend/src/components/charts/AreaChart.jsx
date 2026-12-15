import React, { useId, useState } from 'react';

export function scalePoints(series, width, height, pad = 6) {
  if (!series?.length) return [];
  const values = series.map(p => p.v);
  const min = Math.min(0, ...values), max = Math.max(...values, min + 1);
  const stepX = series.length > 1 ? (width - pad * 2) / (series.length - 1) : 0;
  return series.map((p, i) => ({ ...p, x: pad + i * stepX, y: height - pad - ((p.v - min) / (max - min)) * (height - pad * 2) }));
}

export function linePath(points) {
  return points.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

export function AreaChart({ series, tone = 'brand', height = 120, width = 360, format = v => String(v), label, threshold }) {
  const id = useId().replace(/:/g, '');
  const [hover, setHover] = useState(null);
  const pts = scalePoints(series, width, height);
  if (!pts.length) return <div className="chart-empty">No data yet</div>;
  const area = `${linePath(pts)} L ${pts.at(-1).x} ${height} L ${pts[0].x} ${height} Z`;
  const active = hover !== null ? pts[hover] : null;
  function onMove(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / (box.width || width)) * width;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; });
    setHover(best);
  }
  const thresholdY = threshold !== undefined ? scalePoints([...series, { t: 0, v: threshold }], width, height).at(-1).y : null;
  return <div className={`area-chart tone-${tone}`}>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}
      onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <defs><linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className="grad-top" /><stop offset="1" className="grad-bottom" /></linearGradient></defs>
      {thresholdY !== null && <line x1="0" x2={width} y1={thresholdY} y2={thresholdY} className="threshold" />}
      <path d={area} fill={`url(#g${id})`} />
      <path d={linePath(pts)} className="line" vectorEffect="non-scaling-stroke" />
      {active && <><line x1={active.x} x2={active.x} y1="0" y2={height} className="cursor" vectorEffect="non-scaling-stroke" /><circle cx={active.x} cy={active.y} r="4" className="dot" /></>}
    </svg>
    <div className="chart-readout" aria-live="polite">{active
      ? <><b>{format(active.v)}</b> at {new Date(active.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</>
      : <span>Point at the chart to see a value</span>}</div>
  </div>;
}

export function Sparkline({ series, tone = 'brand', width = 120, height = 32, label = 'Trend' }) {
  const pts = scalePoints(series, width, height, 3);
  if (!pts.length) return null;
  return <svg className={`sparkline tone-${tone}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
    <path d={linePath(pts)} vectorEffect="non-scaling-stroke" />
  </svg>;
}
