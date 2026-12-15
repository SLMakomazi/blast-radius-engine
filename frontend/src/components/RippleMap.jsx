import React from 'react';
import { analysisOf } from '../incident-visuals.js';
import { STATUS, serviceStatuses, worstStatus } from '../lib/health.js';
import { hrefFor } from '../lib/router.js';

const RADII = [0, 92, 160, 224];

/** Places nodes on rings around a centre. Ring 0 is the centre. Deterministic. */
export function rippleLayout(nodes, size = 520) {
  const c = size / 2;
  const byRing = new Map();
  nodes.forEach(n => { const r = Math.min(3, Math.max(0, n.ring)); (byRing.get(r) || byRing.set(r, []).get(r)).push(n); });
  const placed = [];
  for (const [ring, list] of byRing) {
    list.forEach((n, i) => {
      if (ring === 0) { placed.push({ ...n, x: c, y: c, ring }); return; }
      const offset = ring * 2.4; // golden-angle offset so rings don't line up
      const angle = offset + (i / list.length) * Math.PI * 2 - Math.PI / 2;
      placed.push({ ...n, ring, x: c + RADII[ring] * Math.cos(angle), y: c + RADII[ring] * Math.sin(angle) });
    });
  }
  return placed;
}

/** Builds the nodes for the hero: the services of the worst active incident, or one node per application when all is calm. */
export function rippleModel(apps, incidents) {
  const nameOf = (appId, id) => apps.find(a => a.id === appId)?.services?.find(s => s.id === id)?.name || id;
  const active = incidents.filter(i => i.status === 'ACTIVE').sort((a, b) => (b.severityScore || 0) - (a.severityScore || 0))[0];
  if (active) {
    const impacts = analysisOf(active).impacts || [];
    const toStatus = { ORIGIN: 'down', OBSERVED: 'affected', UNEXPECTED: 'affected', THEORETICAL_ONLY: 'risk', UNKNOWN: 'unknown' };
    const nodes = impacts.map(i => ({ id: i.component, name: nameOf(active.applicationId, i.component), status: toStatus[i.state] || 'unknown', ring: i.state === 'ORIGIN' ? 0 : (i.distance ?? 3), href: hrefFor('incidents', active.id) }));
    if (!nodes.some(n => n.ring === 0)) nodes.unshift({ id: active.originComponent, name: nameOf(active.applicationId, active.originComponent), status: 'down', ring: 0, href: hrefFor('incidents', active.id) });
    return { mode: 'incident', nodes, incident: active };
  }
  const ring = apps.length > 10 ? i => (i % 2 ? 2 : 1) : () => 2;
  const nodes = apps.map((a, i) => ({ id: a.id, name: a.name, status: worstStatus(serviceStatuses(a, incidents)), ring: ring(i), href: hrefFor('applications', a.id) }));
  return { mode: 'calm', nodes, incident: null };
}

export function RippleMap({ apps, incidents, onOpenIncident }) {
  const model = rippleModel(apps, incidents);
  const placed = rippleLayout(model.nodes);
  const centre = placed.find(n => n.ring === 0);
  // 'All clear' is only true when every application has answered.
  const clear = placed.some(n => n.status === 'ok') && placed.every(n => n.status === 'ok' || n.status === 'unwatched');
  const failing = placed.some(n => STATUS[n.status].rank >= STATUS.risk.rank);
  const core = !placed.length ? ['Nothing', 'watched'] : clear ? ['All', 'clear'] : failing ? ['Problem', 'found'] : ['Not all', 'checked'];
  const showLabels = model.mode === 'incident' || placed.length <= 12;
  const summary = model.mode === 'incident'
    ? `Blast map. ${centre?.name} is not responding. ` + placed.filter(n => n.ring > 0).map(n => `${n.name}: ${STATUS[n.status].label}`).join('. ')
    : placed.length && clear ? `Blast map. ${placed.length} ${placed.length === 1 ? 'application' : 'applications'}, no problems reported.`
      : placed.length ? `Blast map. ${placed.map(n => `${n.name}: ${STATUS[n.status].label}`).join('. ')}` : 'Blast map. No applications are being watched yet.';
  return <div className={`ripple ripple-${model.mode}`}>
    <svg viewBox="0 0 520 520" role="group" aria-label={summary}>
      {RADII.slice(1).map((r, i) => <circle key={r} cx="260" cy="260" r={r} className={`ring ring-${i + 1}`} />)}
      {model.mode === 'incident' && [0, 1, 2].map(i => <circle key={`w${i}`} cx="260" cy="260" r="40" className="wave" style={{ animationDelay: `${i * 1.1}s` }} />)}
      {model.mode === 'incident' && placed.filter(n => n.ring > 0).map(n => <line key={`l${n.id}`} x1="260" y1="260" x2={n.x} y2={n.y} className={`spoke tone-${STATUS[n.status].tone}`} />)}
      {model.mode === 'calm' && <g className={`core ${clear ? '' : 'is-empty'}`}><circle cx="260" cy="260" r="46" /><text x="260" y="256" textAnchor="middle">{core[0]}</text><text x="260" y="274" textAnchor="middle">{core[1]}</text></g>}
      {placed.map(n => {
        const radius = n.ring === 0 ? 34 : model.mode === 'calm' ? 20 : 11;
        return <a key={n.id} href={n.href} aria-label={`${n.name}: ${STATUS[n.status].label}`} className={`node tone-${STATUS[n.status].tone} ${n.ring === 0 ? 'is-centre' : ''}`} transform={`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`}>
          <title>{`${n.name}: ${STATUS[n.status].label}. Select to open.`}</title>
          <circle r={radius} />
          {showLabels && <text y={radius + 19} textAnchor="middle">{n.name}</text>}
        </a>;
      })}
    </svg>
    {model.mode === 'incident' && onOpenIncident && <button className="ripple-cta" onClick={() => onOpenIncident(model.incident.id)}>See what happened</button>}
  </div>;
}
