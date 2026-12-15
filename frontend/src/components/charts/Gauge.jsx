import React from 'react';

/** Half-circle gauge. `value` is 0–100. Tone picks the colour. */
export function arcPath(cx, cy, r, startDeg, endDeg) {
  const rad = d => (d - 180) * Math.PI / 180;
  const x1 = cx + r * Math.cos(rad(startDeg)), y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg)), y2 = cy + r * Math.sin(rad(endDeg));
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function Gauge({ value = 0, label, caption, tone = 'ok', size = 240 }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const end = Math.max(0.01, (v / 100) * 180);
  const ticks = [0, 25, 50, 75, 100];
  return <figure className={`gauge tone-${tone}`} role="img" aria-label={`${label}: ${v} out of 100. ${caption || ''}`.trim()}>
    <svg viewBox="0 0 240 140" width={size} height={size * 140 / 240} aria-hidden="true">
      <path d={arcPath(120, 124, 96, 0, 180)} className="gauge-track" />
      <path d={arcPath(120, 124, 96, 0, end)} className="gauge-fill" pathLength="100" />
      {ticks.map(t => {
        const a = (t / 100 * 180 - 180) * Math.PI / 180;
        return <line key={t} x1={120 + 112 * Math.cos(a)} y1={124 + 112 * Math.sin(a)} x2={120 + 118 * Math.cos(a)} y2={124 + 118 * Math.sin(a)} className="gauge-tick" />;
      })}
      <text x="120" y="112" textAnchor="middle" className="gauge-value">{v}</text>
      <text x="120" y="134" textAnchor="middle" className="gauge-unit">out of 100</text>
    </svg>
    <figcaption><strong>{label}</strong>{caption && <span>{caption}</span>}</figcaption>
  </figure>;
}
