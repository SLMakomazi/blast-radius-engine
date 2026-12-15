import React, { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, Bot, CheckCircle2, Clock3, Database, GitBranch, Search, Waves } from 'lucide-react';
import { ServiceMap, EvidenceCharts, SignalExplanation } from '../ServiceMap.jsx';
import { analysisOf, matchesIncident, incidentClassification, acceptIncidentDetail, incidentEvidenceTimeline } from '../incident-visuals.js';
import { Donut } from '../components/charts/Donut.jsx';
import { Gauge } from '../components/charts/Gauge.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { displayName, timeAgo, duration } from '../lib/health.js';
import { navigate } from '../lib/router.js';

const statusClass = (value = '') => value.toLowerCase().replaceAll('_', '-');

export function getImpactScope(impacts, involved) {
  if (impacts.length > 0 && involved === impacts.length) return 'Whole chain';
  if (involved > 0) return 'Part of the chain';
  return 'None';
}

function evidenceRowKey(e) {
  return `${e.timestamp}-${e.component}-${e.family}-${e.signal}-${e.provider || ''}`;
}

const observations = n => `${n} observation${n === 1 ? '' : 's'}`;

const severityWords = { CRITICAL: 'Critical', HIGH: 'Serious', MEDIUM: 'Moderate', LOW: 'Minor' };

export function IncidentsPage({ api, apps = [], selectedId = null, pollMs = 5000, now = Date.now() }) {
  const [search, setSearch] = useState('');
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [incidents, setIncidents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [diagnoses, setDiagnoses] = useState({});
  const [diagnosisHistory, setDiagnosisHistory] = useState({});
  const [diagnosisSelection, setDiagnosisSelection] = useState({});
  const [diagnosisHistoryLoading, setDiagnosisHistoryLoading] = useState(false);
  const diagnosisHistoryRequestRef = useRef(0);
  const selectedIdRef = useRef(selectedId);
  const statusRef = useRef(status);
  const listGenerationRef = useRef(0);
  const latestListRequestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [diagnosing, setDiagnosing] = useState(false);
  const [error, setError] = useState('');
  const [evidenceComponent, setEvidenceComponent] = useState(null);
  const [evidenceFamily, setEvidenceFamily] = useState('ALL');

  async function loadIncidents(nextStatus = status, { background = false } = {}) {
    const generation = listGenerationRef.current;
    const request = ++latestListRequestRef.current;
    if (!background) { setLoading(true); setError(''); }
    try {
      const data = await api.listIncidents(nextStatus);
      if (generation !== listGenerationRef.current || request !== latestListRequestRef.current || nextStatus !== statusRef.current) return;
      setIncidents(previous => JSON.stringify(previous) === JSON.stringify(data) ? previous : data);
      // Only an explicit click changes the selected incident; polling refreshes it in place.
      if (selectedIdRef.current) await loadIncident(selectedIdRef.current, { background });
    } catch (e) {
      if (!background) setError(e.message);
    } finally {
      if (!background) setLoading(false);
    }
  }

  async function loadIncident(id, { background = false } = {}) {
    if (!background) setError('');
    try {
      const next = await api.getIncident(id);
      setSelected(prev => acceptIncidentDetail(prev, next, selectedIdRef.current));
    } catch (e) {
      if (!background) setError(e.message);
    }
  }

  async function loadDiagnosisHistory(id) {
    const request = ++diagnosisHistoryRequestRef.current;
    setDiagnosisHistoryLoading(true);
    try {
      const items = await api.listDiagnoses(id);
      if (request !== diagnosisHistoryRequestRef.current || selectedIdRef.current !== id) return;
      setDiagnosisHistory(previous => ({ ...previous, [id]: items }));
      setDiagnosisSelection(previous => previous[id] !== undefined ? previous : ({ ...previous, [id]: items[0]?.diagnosisId ?? null }));
    } catch (e) {
      if (request === diagnosisHistoryRequestRef.current && selectedIdRef.current === id) setError(e.message);
    } finally {
      if (request === diagnosisHistoryRequestRef.current) setDiagnosisHistoryLoading(false);
    }
  }

  async function runDiagnosis() {
    if (!selected) return;
    const id = selected.id;
    setDiagnosing(true); setError('');
    try {
      const result = await api.runDiagnosis(id);
      setDiagnoses(prev => ({ ...prev, [id]: result }));
      setDiagnosisHistory(prev => ({ ...prev, [id]: [result, ...(prev[id] || []).filter(item => item.diagnosisId !== result.diagnosisId)] }));
      setDiagnosisSelection(prev => ({ ...prev, [id]: result.diagnosisId }));
    } catch (e) {
      setError(e.message);
    } finally {
      setDiagnosing(false);
    }
  }

  useEffect(() => {
    selectedIdRef.current = selectedId;
    if (selectedId) void loadIncident(selectedId); else setSelected(null);
  }, [selectedId]);

  useEffect(() => {
    if (selected?.id) void loadDiagnosisHistory(selected.id);
    return () => { diagnosisHistoryRequestRef.current += 1; };
  }, [selected?.id]);

  useEffect(() => {
    statusRef.current = status;
    listGenerationRef.current += 1;
    void loadIncidents(status);
    const timer = window.setInterval(() => { void loadIncidents(status, { background: true }); }, pollMs);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => { setEvidenceComponent(null); setEvidenceFamily('ALL'); setEvidenceSearch(''); }, [selected?.id]);

  const analysis = analysisOf(selected);
  const selectedDiagnosisId = selected ? diagnosisSelection[selected.id] : null;
  const availableDiagnoses = selected ? diagnosisHistory[selected.id] || [] : [];
  const diagnosis = selected ? (availableDiagnoses.find(d => d.diagnosisId === selectedDiagnosisId) || diagnoses[selected.id] || null) : null;
  const impacts = analysis.impacts || [];
  const coverage = analysis.coverage || {};
  const observed = impacts.filter(i => i.state === 'OBSERVED').length;
  const atRisk = impacts.filter(i => i.state === 'THEORETICAL_ONLY').length;
  const unknown = impacts.filter(i => i.state === 'UNKNOWN' || i.state === 'UNEXPECTED').length;
  const maxDepth = impacts.reduce((m, i) => Math.max(m, i.distance ?? 0), 0);
  const originCount = impacts.filter(i => i.state === 'ORIGIN').length;
  const involved = originCount + observed;
  const impactScope = getImpactScope(impacts, involved);
  const timeline = incidentEvidenceTimeline(analysis);
  const evidenceRows = timeline.filter(e =>
    (!evidenceComponent || e.component === evidenceComponent)
    && (evidenceFamily === 'ALL' || e.family === evidenceFamily)
    && `${e.component} ${e.signal} ${e.family}`.toLowerCase().includes(evidenceSearch.trim().toLowerCase()));
  const evidenceCounts = ['LOG', 'METRIC', 'TRACE', 'HEALTH'].reduce((a, f) => ({ ...a, [f]: timeline.filter(e => e.family === f).length }), {});
  const visibleIncidents = incidents.filter(i => matchesIncident(i, search));
  const names = selected ? displayName(apps, selected.applicationId, selected.originComponent) : null;
  const inspectEvidence = (component = null, family = 'ALL') => {
    setEvidenceComponent(component); setEvidenceFamily(family); setEvidenceSearch('');
    document.getElementById('evidence-explorer')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const select = id => { selectedIdRef.current = id; navigate('incidents', id); };

  return <div className="page incidents">
    <header className="page-head"><h1>Problems</h1><p className="muted">What broke, what it affected, and the evidence behind it.</p></header>
    {error && <div className="form-error" role="alert"><AlertTriangle size={18} /> {error}</div>}

    <section className="workspace">
      <div className="incident-column card">
        <div className="segmented" role="tablist" aria-label="Show problems">
          {[['ACTIVE', 'Open now'], ['RESOLVED', 'Fixed']].map(([s, label]) => <button key={s} role="tab" aria-selected={status === s} className={status === s ? 'selected' : ''}
            onClick={() => { statusRef.current = s; listGenerationRef.current += 1; setStatus(s); }}>{label}</button>)}
        </div>
        <label className="search"><Search size={16} aria-hidden="true" /><input aria-label="Search incidents" placeholder="Search service, symptom or ID" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <div className="incident-list">
          {loading && !incidents.length && <div className="empty">Loading problems…</div>}
          {!loading && !visibleIncidents.length && <div className="empty">{search ? 'No problems match your search.' : status === 'ACTIVE' ? 'Nothing is broken right now.' : 'No fixed problems yet.'}</div>}
          {visibleIncidents.map(i => {
            const n = displayName(apps, i.applicationId, i.originComponent);
            return <button key={i.id} className={`incident-item ${selected?.id === i.id ? 'current' : ''}`} onClick={() => select(i.id)}>
              <span className="incident-top"><span className={`severity sev-${statusClass(i.severityLevel)}`}>{severityWords[i.severityLevel] || i.severityLevel}</span>{i.status === 'RESOLVED' ? <StatusBadge status="ok" label="Fixed" size="sm" /> : <StatusBadge status="down" label="Open" size="sm" />}</span>
              <strong>{n.service}</strong>
              <span>{n.app} · {i.environment}</span>
              <small><Clock3 size={12} /> {timeAgo(i.startedAt, now)}</small>
            </button>;
          })}
        </div>
      </div>

      <div className="detail-column">
        {!selected ? <div className="card empty large">Pick a problem on the left to see what happened.</div> : <>
          <section className={`incident-title card tone-${selected.status === 'RESOLVED' ? 'ok' : 'down'}`}>
            <div>
              <h2>{selected.status === 'RESOLVED' ? `${names.service} was down and is fixed` : `${names.service} has stopped working`}</h2>
              <p className="muted">{names.app} · {selected.environment} · started {timeAgo(selected.startedAt, now)}{selected.resolvedAt ? `, fixed after ${duration(selected.startedAt, selected.resolvedAt)}` : ''}</p>
              <p className="tiny muted">{incidentClassification(selected)} · Problem {selected.id.slice(0, 8)}</p>
            </div>
            <span className={`severity sev-${statusClass(selected.severityLevel)} big`}>{severityWords[selected.severityLevel] || selected.severityLevel}</span>
          </section>

          <section className="incident-vitals">
            <div className="card"><Gauge value={selected.severityScore} tone={selected.severityScore >= 70 ? 'down' : selected.severityScore >= 40 ? 'risk' : 'ok'} label="How bad is it?" caption={`Severity score ${selected.severityScore}. Higher means more people are affected.`} size={200} /></div>
            <div className="card"><h3>Who is affected</h3><Donut title="Services in the blast radius" centerValue={impacts.length} centerLabel="services" segments={[
              { key: 'origin', label: 'Where it started', value: originCount, tone: 'down' },
              { key: 'observed', label: 'Having problems', value: observed, tone: 'affected' },
              { key: 'risk', label: 'Could be affected', value: atRisk, tone: 'risk' },
              { key: 'unknown', label: 'Not enough data', value: unknown, tone: 'unknown' },
            ]} /></div>
            <div className="kpi-stack">
              <Kpi icon={<Database />} label="Started at" value={names.service} meta={`${selected.originConfidence?.toLowerCase() || 'unknown'} confidence`} />
              <Kpi icon={<GitBranch />} label="Spread" value={`${maxDepth} ${maxDepth === 1 ? 'step' : 'steps'}`} meta="away from the origin" />
              <Kpi icon={<Waves />} label="Reach" value={impactScope} meta={`${involved} of ${impacts.length} services involved`} />
            </div>
          </section>

          <ServiceMap key={selected.id} incident={selected} onEvidence={component => inspectEvidence(component)} />
          <EvidenceCharts incident={selected} onFamily={family => inspectEvidence(null, family)} />

          <section className="card">
            <div className="section-head"><div><h2>Where the evidence comes from</h2><p className="muted">If a source is missing, the engine can't rule out problems there.</p></div>{coverage.fullyCovered && <CheckCircle2 className="t-ok" aria-label="All sources available" />}</div>
            <div className="coverage-grid">{[['logs', 'LOG', 'Error records'], ['metrics', 'METRIC', 'Measurements'], ['traces', 'TRACE', 'Request journeys'], ['health', 'HEALTH', 'Health checks']].map(([k, f, label]) =>
              <button key={k} className={`coverage-card cov-${statusClass(coverage[k] || 'unknown')}`} onClick={() => inspectEvidence(null, f)}>
                <span>{label}</span><strong>{coverage[k] === 'AVAILABLE' ? 'Working' : coverage[k] === 'PARTIAL' ? 'Partly working' : coverage[k] ? 'Missing' : 'Unknown'}</strong><small>{observations(evidenceCounts[f] || 0)}</small>
              </button>)}</div>
          </section>

          <section className="card evidence-explorer" id="evidence-explorer">
            <div className="section-head"><div><h2>Evidence: {evidenceComponent || 'all services'}</h2><p className="muted">Everything the engine recorded, in plain words. Open a row for the technical detail.</p></div><span className="evidence-total">{observations(evidenceRows.length)}</span></div>
            <label className="search"><Search size={16} aria-hidden="true" /><input aria-label="Search evidence" placeholder="Search evidence by service or symptom" value={evidenceSearch} onChange={e => setEvidenceSearch(e.target.value)} /></label>
            <div className="evidence-tabs">{['ALL', 'LOG', 'METRIC', 'TRACE', 'HEALTH'].map(f => <button key={f} className={evidenceFamily === f ? 'selected' : ''} onClick={() => setEvidenceFamily(f)}>{({ ALL: 'All', LOG: 'Error records', METRIC: 'Measurements', TRACE: 'Request journeys', HEALTH: 'Health checks' })[f]}</button>)}{evidenceComponent && <button onClick={() => setEvidenceComponent(null)}>All services</button>}</div>
            {analysis.collectionLimited && <div className="callout warn">The evidence limit was reached. Earlier history is kept; some later observations may be missing.</div>}
            <div className="evidence-list">
              {!evidenceRows.length && <div className="empty">No evidence matches these filters.</div>}
              {evidenceRows.slice(0, 100).map(e => <div className="evidence-row" key={evidenceRowKey(e)}><time>{new Date(e.timestamp).toLocaleTimeString()}</time><span className={`evidence-family fam-${statusClass(e.family)}`}>{e.family}</span><strong>{e.component}</strong><div className="plain-evidence"><SignalExplanation signal={e.signal} /></div></div>)}
            </div>
            {evidenceRows.length > 100 && <div className="evidence-more">Showing the first 100 of {evidenceRows.length} observations.</div>}
          </section>

          <section className="card ai-panel" id="ai-diagnosis">
            <div className="section-head"><div><h2>AI explanation</h2><p className="muted">An optional summary written from the evidence above. The AI does not decide what broke.</p></div>
              <button className="btn btn-primary" onClick={runDiagnosis} disabled={diagnosing}>{diagnosing ? 'Writing explanation…' : diagnosis ? 'Write again' : 'Explain this problem'} <Bot size={16} /></button>
            </div>
            {diagnosisHistoryLoading && <p className="muted">Loading saved explanations…</p>}
            {availableDiagnoses.length > 0 && <label className="diagnosis-meta">Saved explanations
              <select aria-label="Select saved diagnosis" value={selectedDiagnosisId || ''} onChange={e => setDiagnosisSelection(previous => ({ ...previous, [selected.id]: e.target.value }))}>
                {availableDiagnoses.map((d, index) => <option key={d.diagnosisId || index} value={d.diagnosisId || ''}>{`Version ${d.evidenceVersion ?? '?'} · ${d.evidenceCapturedAt ? new Date(d.evidenceCapturedAt).toLocaleString() : `saved result ${index + 1}`}`}</option>)}
              </select>
            </label>}
            {diagnosis ? <Diagnosis data={diagnosis} /> : <div className="ai-placeholder"><Bot size={28} /><span>Ask for a plain-language explanation and suggested next steps.</span></div>}
          </section>
        </>}
      </div>
    </section>
  </div>;
}

function Kpi({ icon, label, value, meta }) {
  return <div className="kpi card"><span className="icon-chip">{icon}</span><div><span>{label}</span><strong>{value}</strong><small>{meta}</small></div></div>;
}

export function Diagnosis({ data }) {
  const groups = [['Do now', data.immediateActions], ['Do soon', data.mediumTermActions], ['Longer term', data.strategicActions]];
  return <div className="diagnosis">
    <div className="diagnosis-meta"><span>{data.provider}</span><span>{data.model}</span>{data.evidenceVersion != null && <span>Evidence version {data.evidenceVersion}</span>}</div>
    <div className="diagnosis-copy"><h3>Summary</h3><p>{data.summary}</p><h3>Probable cause</h3><p>{data.probableCause}</p></div>
    <div className="actions">{groups.map(([name, items]) => <div key={name}><h3>{name}</h3><ol>{(items || []).map(x => <li key={`${name}-${x}`}>{x}</li>)}</ol></div>)}</div>
    {!!data.limitations?.length && <div className="limitations"><h3>Limitations</h3>{data.limitations.map(x => <p key={`limitation-${x}`}>{x}</p>)}</div>}
  </div>;
}
