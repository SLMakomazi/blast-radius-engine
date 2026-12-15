import React from 'react';
import { STATUS } from '../lib/health.js';

export function StatusBadge({ status = 'unknown', label, size = 'md' }) {
  const info = STATUS[status] || STATUS.unknown;
  return <span className={`status-badge tone-${info.tone} size-${size}`} title={info.meaning}>
    <i aria-hidden="true" />{label || info.label}
  </span>;
}

export function Explain({ title = 'What does this mean?', children }) {
  return <details className="explain"><summary>{title}</summary><div>{children}</div></details>;
}

export function SampleTag({ children = 'Sample data' }) {
  return <span className="sample-tag" title="These numbers are placeholders until live telemetry is connected.">{children}</span>;
}
