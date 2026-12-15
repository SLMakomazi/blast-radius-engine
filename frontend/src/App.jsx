import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, LayoutDashboard, Layers, PlusCircle, Siren } from 'lucide-react';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { ApplicationsPage } from './pages/ApplicationsPage.jsx';
import { OnboardPage } from './pages/OnboardPage.jsx';
import { IncidentsPage } from './pages/IncidentsPage.jsx';
import { HelpPage } from './pages/HelpPage.jsx';
import { useHashRoute, hrefFor, navigate } from './lib/router.js';

const NAV = [
  { page: 'overview', label: 'Overview', icon: LayoutDashboard },
  { page: 'incidents', label: 'Problems', icon: Siren },
  { page: 'applications', label: 'Applications', icon: Layers },
  { page: 'onboard', label: 'Onboard an app', icon: PlusCircle },
  { page: 'help', label: 'How to read this', icon: BookOpen },
];

export function App({ api, pollMs = 10000, clock = () => Date.now() }) {
  const route = useHashRoute();
  const [apps, setApps] = useState([]);
  const [source, setSource] = useState(null);
  const [active, setActive] = useState([]);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  const refresh = useCallback(async () => {
    const [appsResult, incidentsResult] = await Promise.allSettled([api.listApplications(), api.listIncidents('ACTIVE')]);
    if (appsResult.status === 'fulfilled') { setApps(appsResult.value.items); setSource(appsResult.value.source); }
    if (incidentsResult.status === 'fulfilled') setActive(incidentsResult.value);
    const failed = [appsResult, incidentsResult].find(r => r.status === 'rejected');
    setError(failed ? `Live updates stopped: ${failed.reason?.message || 'the engine did not answer'}. Showing the last data received.` : '');
    setUpdatedAt(clock());
  }, [api, clock]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), pollMs);
    return () => window.clearInterval(t);
  }, [refresh, pollMs]);

  async function onboard(manifest) {
    const result = await api.createApplication(manifest);
    await refresh();
    return result;
  }
  async function remove(id) {
    try { await api.removeApplication(id); await refresh(); navigate('applications'); }
    catch (e) { setError(`The application was not removed: ${e.message}`); }
  }

  const now = updatedAt ?? clock();
  const openIncident = id => navigate('incidents', id);
  let content;
  switch (route.page) {
    case 'overview': content = <OverviewPage apps={apps} incidents={active} now={now} onOpenIncident={openIncident} />; break;
    case 'applications': content = <ApplicationsPage apps={apps} incidents={active} selectedId={route.id} onRemove={remove} now={now} source={source} />; break;
    case 'onboard': content = <OnboardPage existingIds={apps.map(a => a.id)} onSubmit={onboard} />; break;
    case 'incidents': content = <IncidentsPage api={api} apps={apps} selectedId={route.id} now={now} />; break;
    case 'help': content = <HelpPage />; break;
    default: content = <div className="page empty-state"><h1>Page not found</h1><a className="btn btn-primary" href={hrefFor('overview')}>Go to the overview</a></div>;
  }

  return <div className="shell">
    <a className="skip-link" href="#main">Skip to content</a>
    <aside className="sidebar">
      <a className="brand" href={hrefFor('overview')} aria-label="Blast Radius home">
        <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" className="b-ring" /><circle cx="20" cy="20" r="11" className="b-ring" /><circle cx="20" cy="20" r="4.5" className="b-core" /></svg>
        <span><strong>Blast Radius</strong><small>by MadlangaAI</small></span>
      </a>
      <nav aria-label="Main">{NAV.map(({ page, label, icon: Icon }) => {
        const current = route.page === page;
        return <a key={page} href={hrefFor(page)} className={current ? 'current' : ''} aria-current={current ? 'page' : undefined}>
          <Icon size={19} aria-hidden="true" /><span>{label}</span>
          {page === 'incidents' && active.length > 0 && <b className="nav-count" aria-label={`${active.length} open`}>{active.length}</b>}
        </a>;
      })}</nav>
      <div className="sidebar-foot">
        <span className={`live-dot ${error ? 'stale' : ''}`} aria-hidden="true" />
        <span>{error ? 'Updates paused' : 'Watching live'}{updatedAt && <small>Updated {new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</small>}</span>
      </div>
    </aside>
    <main id="main" tabIndex={-1}>
      {api.mode === 'demo' && <div className="banner demo">You're looking at sample data. Nothing here is a real system.</div>}
      {error && <div className="banner error" role="alert"><AlertTriangle size={16} aria-hidden="true" /> {error}</div>}
      {content}
    </main>
  </div>;
}
