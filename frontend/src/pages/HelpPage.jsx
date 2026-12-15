import React from 'react';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { STATUS } from '../lib/health.js';

const TERMS = [
  ['Application', 'Something your business runs, such as an online shop. It is made of several services.'],
  ['Service', 'One running part of an application: a website, an API, a database or a background worker.'],
  ['Blast radius', 'Everything that can be hurt when one service breaks, because it depends on that service directly or through others.'],
  ['Origin', 'The service where the problem most likely started.'],
  ['Health check', 'A web address the engine calls every few seconds. If it stops answering, the service is not responding.'],
  ['Telemetry', 'The data a service sends about itself: how busy it is, errors, and how long requests take.'],
  ['Onboarding', 'Telling the engine about an application so it can start watching it.'],
];

export function HelpPage() {
  return <div className="page help">
    <header className="page-head"><h1>How to read this dashboard</h1><p className="muted">No technical background needed.</p></header>
    <section className="card">
      <h2>What the colours mean</h2>
      <ul className="legend-list">{['down', 'affected', 'risk', 'unknown', 'unwatched', 'ok'].map(k => <li key={k}><StatusBadge status={k} /><span>{STATUS[k].meaning}</span></li>)}</ul>
    </section>
    <section className="card">
      <h2>Words you will see</h2>
      <dl className="glossary">{TERMS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
    </section>
    <section className="card">
      <h2>How an application gets onboarded</h2>
      <ol className="next-steps">
        <li>Someone fills in the onboarding steps: the app's name, where it runs, its services and how they connect.</li>
        <li>The engine saves this as an onboarding file. Teams can also keep the file in a repository, one folder per app.</li>
        <li>Each service sends its data with the app's ID attached, from AWS, Azure, Google Cloud, Kubernetes or your own servers.</li>
        <li>The engine checks every service and draws the blast map the moment something breaks.</li>
      </ol>
    </section>
  </div>;
}
