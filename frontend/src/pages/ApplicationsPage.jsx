import React, { useState } from 'react';
import { ArrowLeft, Plus, Search, Trash2 } from 'lucide-react';
import { StatusBadge, Explain } from '../components/StatusBadge.jsx';
import { MiniGraph, CopyBlock } from './OnboardPage.jsx';
import { AppTile } from './OverviewPage.jsx';
import { serviceStatuses, worstStatus, STATUS } from '../lib/health.js';
import { PLATFORMS, SERVICE_TYPES, TELEMETRY_METHODS, toYaml } from '../lib/onboarding.js';
import { hrefFor } from '../lib/router.js';

export function ApplicationsPage({ apps, incidents, selectedId, onRemove, now = Date.now(), source }) {
  const [query, setQuery] = useState('');
  if (selectedId) {
    const app = apps.find(a => a.id === selectedId);
    if (!app) return <div className="page"><a className="text-link" href={hrefFor('applications')}><ArrowLeft size={16} /> All applications</a>
      <div className="empty-state"><p>No application has the ID “{selectedId}”. It may have been removed.</p></div></div>;
    return <ApplicationDetail app={app} incidents={incidents} onRemove={onRemove} />;
  }
  const q = query.trim().toLowerCase();
  const visible = apps.filter(a => `${a.name} ${a.id} ${a.team} ${a.platform} ${a.services.map(s => s.name).join(' ')}`.toLowerCase().includes(q));
  return <div className="page applications">
    <header className="page-head with-action">
      <div><h1>Applications</h1><p className="muted">{apps.length} onboarded. Select one to see its services.</p></div>
      <a className="btn btn-primary" href={hrefFor('onboard')}><Plus size={16} /> Onboard an application</a>
    </header>
    {source === 'browser' && <p className="callout warn">The engine's application registry isn't available yet, so apps you onboard are kept in this browser only.</p>}
    <label className="search"><Search size={16} aria-hidden="true" /><input aria-label="Search applications" placeholder="Search by app, service or team" value={query} onChange={e => setQuery(e.target.value)} /></label>
    {!apps.length ? <div className="empty-state"><p>No applications yet.</p><a className="btn btn-primary" href={hrefFor('onboard')}>Onboard your first application</a></div>
      : !visible.length ? <div className="empty-state"><p>No application matches “{query}”.</p></div>
        : <div className="app-grid">{visible.map(app => <AppTile key={app.id} app={app} statuses={serviceStatuses(app, incidents)} now={Math.floor(now / 60000) * 60000} />)}</div>}
  </div>;
}

function ApplicationDetail({ app, incidents, onRemove }) {
  const statuses = serviceStatuses(app, incidents);
  const worst = worstStatus(statuses);
  const [confirm, setConfirm] = useState(false);
  const removable = app.source === 'browser' || app.source === 'server';
  const platform = PLATFORMS.find(p => p.id === app.platform);
  const typeLabel = id => SERVICE_TYPES.find(t => t.id === id)?.label || id;
  const manifest = { apiVersion: 'blast-radius/v1', kind: 'Application', metadata: { id: app.id, name: app.name, environment: app.environment, ...(app.team ? { team: app.team } : {}) }, hosting: { platform: app.platform, ...(app.region ? { region: app.region } : {}) }, telemetry: app.telemetry, services: app.services.map(s => ({ id: s.id, name: s.name, type: s.type, ...(s.healthUrl ? { healthUrl: s.healthUrl } : {}), dependsOn: s.dependsOn })) };
  return <div className="page app-detail">
    <a className="text-link" href={hrefFor('applications')}><ArrowLeft size={16} /> All applications</a>
    <header className={`detail-hero tone-${worst}`}>
      <div>
        <h1>{app.name}</h1>
        <p className="muted">{app.description || 'No description'}</p>
        <p className="meta-line">{platform?.label || 'Other'}{app.region && `, ${app.region}`} · {app.environment}{app.team && ` · Owned by ${app.team}`}</p>
      </div>
      <StatusBadge status={worst} size="lg" />
    </header>

    <section className="card">
      <h2>Services</h2>
      <table className="service-table">
        <thead><tr><th scope="col">Service</th><th scope="col">Kind</th><th scope="col">Status</th><th scope="col">Needs</th></tr></thead>
        <tbody>{app.services.map(s => <tr key={s.id}>
          <th scope="row">{s.name}<small>{s.healthUrl || 'No health address'}</small></th>
          <td>{typeLabel(s.type)}</td>
          <td><StatusBadge status={statuses[s.id] || 'ok'} size="sm" /></td>
          <td>{s.dependsOn.map(d => app.services.find(o => o.id === d)?.name || d).join(', ') || '—'}</td>
        </tr>)}</tbody>
      </table>
      <Explain>{Object.entries(STATUS).map(([k, v]) => <p key={k}><StatusBadge status={k} size="sm" /> {v.meaning}</p>)}</Explain>
    </section>

    <div className="two-col">
      <section className="card"><h2>How the parts connect</h2><p className="muted">Arrows point from a service to what it needs.</p><MiniGraph services={app.services} /></section>
      <section className="card"><h2>Onboarding file</h2><p className="muted">Data source: {TELEMETRY_METHODS.find(m => m.id === app.telemetry?.method)?.label || 'Not set'}</p>
        <CopyBlock text={`# Onboarding file for ${app.name}${toYaml(manifest)}\n`} label="Copy file" downloadName={`${app.id}-${app.environment}.yaml`} /></section>
    </div>

    {removable && <section className="danger-zone">
      {!confirm ? <button className="btn btn-ghost danger" onClick={() => setConfirm(true)}><Trash2 size={16} /> Stop watching this application</button>
        : <div className="confirm"><p>Stop watching {app.name}? Its history stays, but no new problems will be detected.</p>
          <button className="btn btn-danger" onClick={() => onRemove(app.id)}>Yes, stop watching</button>
          <button className="btn btn-ghost" onClick={() => setConfirm(false)}>Keep watching</button></div>}
    </section>}
  </div>;
}
