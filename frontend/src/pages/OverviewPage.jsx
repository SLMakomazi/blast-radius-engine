import React, { useMemo } from 'react';
import { Activity, AlertOctagon, Gauge as GaugeIcon, Timer } from 'lucide-react';
import { RippleMap } from '../components/RippleMap.jsx';
import { Gauge } from '../components/charts/Gauge.jsx';
import { Donut } from '../components/charts/Donut.jsx';
import { AreaChart, Sparkline } from '../components/charts/AreaChart.jsx';
import { StatusBadge, Explain, SampleTag } from '../components/StatusBadge.jsx';
import { headline, healthScore, countByStatus, scoreMood, serviceStatuses, worstStatus, timeAgo, displayName } from '../lib/health.js';
import { systemTelemetry, summarize, formatNumber, describeErrorRate, describeLatency, sampleSeries } from '../lib/telemetry.js';
import { PLATFORMS } from '../lib/onboarding.js';
import { hrefFor } from '../lib/router.js';

export function OverviewPage({ apps, incidents, now = Date.now(), onOpenIncident }) {
  const active = incidents.filter(i => i.status === 'ACTIVE');
  const head = headline(apps, incidents);
  const score = healthScore(apps, incidents);
  const mood = scoreMood(score);
  const counts = countByStatus(apps, incidents);
  const totalServices = Object.values(counts).reduce((a, b) => a + b, 0);
  const minuteBucket = Math.floor(now / 60000) * 60000;
  const telemetry = useMemo(() => systemTelemetry({ troubled: active.length > 0, now: minuteBucket }), [active.length, minuteBucket]);
  const traffic = summarize(telemetry.traffic), errors = summarize(telemetry.errors), latency = summarize(telemetry.latency);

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
          <p>The circle in the middle is the part that broke. Each ring further out is one more step away. Lines show who depends on it.</p>
          <p><b className="t-down">Red</b> is not responding. <b className="t-affected">Orange</b> is having problems because of it. <b className="t-risk">Yellow</b> could be affected next. <b className="t-ok">Green</b> means no problems reported.</p>
        </Explain>
      </div>
      <RippleMap apps={apps} incidents={incidents} />
    </section>

    <section className="vitals" aria-label="System vitals">
      <article className="card vital-gauge">
        <Gauge value={score ?? 0} tone={mood.tone} label={`System health: ${mood.word}`} caption={score === null ? 'Onboard an application to see its health' : `${counts.ok} of ${totalServices} services have no reported problems`} />
      </article>
      <article className="card vital-donut">
        <h2>Services right now</h2>
        <Donut title="Services by status" centerValue={totalServices} centerLabel="services" segments={[
          { key: 'ok', label: 'No problems', value: counts.ok, tone: 'ok' },
          { key: 'risk', label: 'Could be affected', value: counts.risk, tone: 'risk' },
          { key: 'affected', label: 'Having problems', value: counts.affected, tone: 'affected' },
          { key: 'down', label: 'Not responding', value: counts.down, tone: 'down' },
          { key: 'unknown', label: 'Not enough data', value: counts.unknown, tone: 'unknown' },
        ]} />
      </article>
      <article className="card vital-numbers">
        <h2>Problems open now</h2>
        <p className={`big-number ${active.length ? 't-down' : 't-ok'}`}>{active.length}</p>
        <p className="muted">{active.length ? `Oldest started ${timeAgo([...active].sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0].startedAt, now)}` : 'Nothing is broken right now'}</p>
        <a className="text-link" href={hrefFor('incidents')}>All problems and history</a>
      </article>
    </section>

    {apps.length > 0 && <section className="telemetry" aria-labelledby="telemetry-title">
      <div className="section-head">
        <div><h2 id="telemetry-title">How the system is behaving</h2><p className="muted">The last 30 minutes, across all applications.</p></div>
        <SampleTag>Sample data until live telemetry is connected</SampleTag>
      </div>
      <div className="telemetry-grid">
        <TelemetryCard icon={<Activity />} title="How busy" value={`${formatNumber(traffic.last)} / min`} words={traffic.change < -0.2 ? 'Fewer people than usual are getting through' : 'Normal traffic'} tone="brand">
          <AreaChart series={telemetry.traffic} tone="brand" label="Requests per minute over 30 minutes" format={v => `${formatNumber(v)} requests/min`} />
        </TelemetryCard>
        <TelemetryCard icon={<AlertOctagon />} title="Failed requests" value={`${formatNumber(errors.last, { decimals: 1 })}%`} words={describeErrorRate(errors.last)} tone={errors.last >= 5 ? 'down' : errors.last >= 1 ? 'risk' : 'ok'}>
          <AreaChart series={telemetry.errors} tone={errors.last >= 5 ? 'down' : 'ok'} threshold={5} label="Percentage of failed requests over 30 minutes" format={v => `${formatNumber(v, { decimals: 1 })}% failed`} />
        </TelemetryCard>
        <TelemetryCard icon={<Timer />} title="Response time" value={`${formatNumber(latency.last)} ms`} words={describeLatency(latency.last)} tone={latency.last >= 1000 ? 'down' : latency.last >= 300 ? 'risk' : 'ok'}>
          <AreaChart series={telemetry.latency} tone={latency.last >= 1000 ? 'affected' : 'brand'} threshold={1000} label="Average response time over 30 minutes" format={v => `${formatNumber(v)} ms`} />
        </TelemetryCard>
      </div>
    </section>}

    <section aria-labelledby="apps-title">
      <div className="section-head">
        <div><h2 id="apps-title">Applications</h2><p className="muted">Every app you have onboarded, worst first.</p></div>
        <a className="btn btn-primary" href={hrefFor('onboard')}>Onboard an application</a>
      </div>
      {!apps.length ? <div className="empty-state"><GaugeIcon /><p>No applications yet. Onboard one to start watching it.</p></div> :
        <div className="app-strip">{[...apps].map(app => ({ app, statuses: serviceStatuses(app, incidents) }))
          .sort((a, b) => ['down', 'affected', 'risk', 'unknown', 'ok'].indexOf(worstStatus(a.statuses)) - ['down', 'affected', 'risk', 'unknown', 'ok'].indexOf(worstStatus(b.statuses)))
          .map(({ app, statuses }) => <AppTile key={app.id} app={app} statuses={statuses} now={minuteBucket} />)}</div>}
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

function TelemetryCard({ icon, title, value, words, tone, children }) {
  return <article className={`card telemetry-card tone-${tone}`}>
    <header><span className="icon-chip">{icon}</span><h3>{title}</h3></header>
    <p className="telemetry-value">{value}</p>
    <p className="telemetry-words">{words}</p>
    {children}
  </article>;
}

export function AppTile({ app, statuses, now }) {
  const worst = worstStatus(statuses);
  const platform = PLATFORMS.find(p => p.id === app.platform);
  const series = sampleSeries({ seed: app.id, points: 20, base: 100, now, troubleFrom: worst === 'ok' ? null : 0.7, troubleFactor: 0.4 });
  const broken = Object.values(statuses).filter(s => s !== 'ok').length;
  return <a className={`app-tile tone-${worst}`} href={hrefFor('applications', app.id)}>
    <div className="app-tile-top"><strong>{app.name}</strong><StatusBadge status={worst} size="sm" /></div>
    <p className="muted">{platform?.short || 'Other'} · {app.environment}</p>
    <Sparkline series={series} tone={worst === 'ok' ? 'ok' : 'down'} label={`${app.name} traffic trend (sample)`} />
    <p className="app-tile-foot">{broken ? `${broken} of ${app.services.length} services need attention` : `All ${app.services.length} services fine`}</p>
  </a>;
}
