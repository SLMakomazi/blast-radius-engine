import React from 'react';
import { Gauge as GaugeIcon } from 'lucide-react';
import { RippleMap } from '../components/RippleMap.jsx';
import { Gauge } from '../components/charts/Gauge.jsx';
import { Donut } from '../components/charts/Donut.jsx';
import { StatusBadge, Explain } from '../components/StatusBadge.jsx';
import { headline, healthScore, countByStatus, scoreMood, serviceStatuses, worstStatus, timeAgo, displayName } from '../lib/health.js';
import { PLATFORMS } from '../lib/onboarding.js';
import { hrefFor } from '../lib/router.js';

export function OverviewPage({ apps, incidents, now = Date.now(), onOpenIncident }) {
  const active = incidents.filter(i => i.status === 'ACTIVE');
  const head = headline(apps, incidents);
  const score = healthScore(apps, incidents);
  const mood = scoreMood(score);
  const counts = countByStatus(apps, incidents);
  const totalServices = Object.values(counts).reduce((a, b) => a + b, 0);

  return <div className="page overview">
    <section className={`hero tone-${head.tone}`}>
      <div className="hero-copy">
        <p className="hero-kicker"><span className={`pulse-dot tone-${head.tone}`} />{active.length ? 'Something needs attention' : 'Live status'}</p>
        <h1>{head.title}</h1>
        <p className="hero-detail">{head.detail}</p>
        <div className="hero-actions">
          {head.incidentId && <button className="btn btn-danger" onClick={() => onOpenIncident(head.incidentId)}>See what happened</button>}
          {!apps.length && <a className="btn btn-primary" href={hrefFor('onboard')}>Onboard an application</a>}
          {apps.length > 0 && !head.incidentId && <a className="btn btn-ghost" href={hrefFor('applications')}>View applications</a>}
        </div>
        <Explain title="How to read the blast map">
          <p>When nothing is broken, each circle is one of your applications. Select one to open it.</p>
          <p>When something breaks, the map shows the services of that application instead. The circle in the middle is the part that broke. Each ring further out is one more step away. Lines show who depends on it.</p>
          <p><b className="t-down">Red</b> is not responding. <b className="t-affected">Orange</b> is having problems because of it. <b className="t-risk">Yellow</b> could be affected next. <b className="t-ok">Green</b> means no problems reported.</p>
        </Explain>
      </div>
      <RippleMap apps={apps} incidents={incidents} />
    </section>

    <section className="vitals" aria-label="System vitals">
      <article className="card vital-gauge">
        <Gauge value={score ?? 0} tone={mood.tone} label={`System health: ${mood.word}`} caption={!apps.length ? 'Onboard an application to see its health' : score === null ? 'Waiting for the first successful health check' : `${counts.ok} of ${totalServices} services have no reported problems`} />
      </article>
      <article className="card vital-donut">
        <h2>Services right now</h2>
        <Donut title="Services by status" centerValue={totalServices} centerLabel="services" segments={[
          { key: 'ok', label: 'No problems', value: counts.ok, tone: 'ok' },
          { key: 'risk', label: 'Could be affected', value: counts.risk, tone: 'risk' },
          { key: 'affected', label: 'Having problems', value: counts.affected, tone: 'affected' },
          { key: 'down', label: 'Not responding', value: counts.down, tone: 'down' },
          { key: 'unknown', label: 'Not enough data', value: counts.unknown, tone: 'unknown' },
          { key: 'unwatched', label: 'Not checked', value: counts.unwatched, tone: 'unknown' },
        ]} />
      </article>
      <article className="card vital-numbers">
        <h2>Problems open now</h2>
        <p className={`big-number ${active.length ? 't-down' : 't-ok'}`}>{active.length}</p>
        <p className="muted">{active.length ? `Oldest started ${timeAgo([...active].sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0].startedAt, now)}` : counts.down ? 'A service just stopped responding' : counts.ok ? 'Nothing is broken right now' : 'No problems reported'}</p>
        <a className="text-link" href={hrefFor('incidents')}>All problems and history</a>
      </article>
    </section>

    <section aria-labelledby="apps-title">
      <div className="section-head">
        <div><h2 id="apps-title">Applications</h2><p className="muted">Every app you have onboarded, worst first.</p></div>
        <a className="btn btn-primary" href={hrefFor('onboard')}>Onboard an application</a>
      </div>
      {!apps.length ? <div className="empty-state"><GaugeIcon /><p>No applications yet. Onboard one to start watching it.</p></div> :
        <div className="app-strip">{[...apps].map(app => ({ app, statuses: serviceStatuses(app, incidents) }))
          .sort((a, b) => ['down', 'affected', 'risk', 'unknown', 'ok', 'unwatched'].indexOf(worstStatus(a.statuses)) - ['down', 'affected', 'risk', 'unknown', 'ok', 'unwatched'].indexOf(worstStatus(b.statuses)))
          .map(({ app, statuses }) => <AppTile key={app.id} app={app} statuses={statuses} />)}</div>}
    </section>

    {active.length > 0 && <section aria-labelledby="open-title">
      <h2 id="open-title">Open problems</h2>
      <ul className="problem-list">{active.map(i => {
        const names = displayName(apps, i.applicationId, i.originComponent);
        return <li key={i.id}><button onClick={() => onOpenIncident(i.id)}><StatusBadge status="down" /><span><b>{names.service}</b> in {names.app}</span><span className="muted">started {timeAgo(i.startedAt, now)}</span></button></li>;
      })}</ul>
    </section>}
  </div>;
}

export function AppTile({ app, statuses }) {
  const worst = worstStatus(statuses);
  const platform = PLATFORMS.find(p => p.id === app.platform);
  const all = Object.values(statuses);
  const broken = all.filter(s => ['down', 'affected', 'risk'].includes(s)).length;
  const unsure = all.filter(s => s === 'unknown').length;
  const fine = all.filter(s => s === 'ok').length;
  const summary = broken ? `${broken} of ${app.services.length} services need attention`
    : unsure ? `${unsure} of ${app.services.length} services could not be checked`
      : fine === app.services.length ? `All ${fine} services fine` : `${fine} of ${app.services.length} services checked, all fine`;
  return <a className={`app-tile tone-${worst}`} href={hrefFor('applications', app.id)}>
    <div className="app-tile-top"><strong>{app.name}</strong><StatusBadge status={worst} size="sm" /></div>
    <p className="muted">{platform?.short || 'Other'} · {app.environment}</p>
    <p className="app-tile-foot">{summary}</p>
  </a>;
}
