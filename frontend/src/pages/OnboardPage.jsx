import React, { useId, useMemo, useState } from 'react';
import { Check, Cloud, Copy, Download, Plus, Server, Trash2, Boxes, Building2, Globe2, CircleHelp } from 'lucide-react';
import {
  PLATFORMS, ENVIRONMENTS, SERVICE_TYPES, TELEMETRY_METHODS, STEPS,
  emptyDraft, withName, withService, addService, removeService, toggleDependency,
  validateStep, validateAll, toManifest, manifestYaml, otelSnippet, findCycle, layoutDependencyGraph, sanitizeIdInput,
} from '../lib/onboarding.js';
import { hrefFor } from '../lib/router.js';

const platformIcon = { aws: Cloud, azure: Cloud, gcp: Cloud, kubernetes: Boxes, 'on-prem': Building2, other: Globe2 };

export function OnboardPage({ existingIds = [], onSubmit, initialDraft }) {
  const [draft, setDraft] = useState(() => initialDraft || emptyDraft());
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const current = STEPS[step];
  const errors = useMemo(() => validateStep(current.id, draft, existingIds), [current.id, draft, existingIds]);
  const show = key => touched && errors[key];

  function next() {
    setTouched(true);
    if (Object.keys(errors).length) return;
    setTouched(false);
    setStep(s => Math.min(STEPS.length - 1, s + 1));
  }
  function back() { setTouched(false); setStep(s => Math.max(0, s - 1)); }
  function goTo(i) {
    // You can jump back freely, but only forward past steps that are complete.
    if (i <= step) { setTouched(false); setStep(i); return; }
    for (let k = 0; k < i; k++) {
      if (Object.keys(validateStep(STEPS[k].id, draft, existingIds)).length) { setTouched(true); setStep(k); return; }
    }
    setStep(i);
  }
  async function submit() {
    const all = validateAll(draft, existingIds);
    if (Object.keys(all).length) { setError('Some details are missing. Go back to the steps marked in red.'); return; }
    setSaving(true); setError('');
    try { setResult(await onSubmit(toManifest(draft))); }
    catch (e) { setError(`The application was not onboarded: ${e.message}`); }
    finally { setSaving(false); }
  }

  if (result) return <SuccessView draft={draft} result={result} onAnother={() => { setDraft(emptyDraft()); setStep(0); setResult(null); }} />;

  return <div className="page onboard">
    <header className="page-head">
      <h1>Onboard an application</h1>
      <p className="muted">Tell the engine what your app is made of. It takes about three minutes, and nothing changes in your app.</p>
    </header>

    <ol className="stepper" aria-label="Onboarding steps">
      {STEPS.map((s, i) => {
        const done = i < step;
        return <li key={s.id} className={`${i === step ? 'current' : ''} ${done ? 'done' : ''}`}>
          <button type="button" onClick={() => goTo(i)} aria-current={i === step ? 'step' : undefined}>
            <span className="step-dot">{done ? <Check size={16} /> : i + 1}</span>
            <span className="step-text"><b>{s.title}</b><small>{s.help}</small></span>
          </button>
        </li>;
      })}
    </ol>

    <div className="onboard-body">
      <section className="card onboard-form" aria-labelledby="step-title">
        <h2 id="step-title">{current.title}</h2>

        {current.id === 'about' && <>
          <Field label="Application name" hint="The name your team uses, e.g. Online Store." error={show('name')}>
            <input value={draft.name} onChange={e => setDraft(withName(draft, e.target.value))} placeholder="Online Store" autoFocus />
          </Field>
          <Field label="Application ID" hint="Used to match data to this app. Lowercase, no spaces." error={show('id')}>
            <input value={draft.id} onChange={e => setDraft({ ...draft, id: sanitizeIdInput(e.target.value), idEdited: true })} placeholder="online-store" />
          </Field>
          <fieldset className="choice-group">
            <legend>Where does it run?</legend>
            {show('platform') && <p className="field-error" role="alert">{errors.platform}</p>}
            <div className="choice-grid">{PLATFORMS.map(p => {
              const Icon = platformIcon[p.id] || Server;
              return <label key={p.id} className={`choice ${draft.platform === p.id ? 'selected' : ''}`}>
                <input type="radio" name="platform" value={p.id} checked={draft.platform === p.id} onChange={() => setDraft({ ...draft, platform: p.id })} />
                <Icon size={22} aria-hidden="true" /><b>{p.label}</b><small>{p.hint}</small>
              </label>;
            })}</div>
          </fieldset>
          <div className="field-row">
            <Field label="Environment" hint="Which copy of the app this is.">
              <select value={draft.environment} onChange={e => setDraft({ ...draft, environment: e.target.value })}>
                {ENVIRONMENTS.map(env => <option key={env.id} value={env.id}>{env.label}: {env.hint}</option>)}
              </select>
            </Field>
            <Field label="Region or location (optional)" hint="e.g. af-south-1 or Johannesburg office.">
              <input value={draft.region} onChange={e => setDraft({ ...draft, region: e.target.value })} />
            </Field>
          </div>
          <div className="field-row">
            <Field label="Team that owns it (optional)"><input value={draft.team} onChange={e => setDraft({ ...draft, team: e.target.value })} placeholder="Commerce" /></Field>
            <Field label="Short description (optional)"><input value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} placeholder="The shop customers buy from" /></Field>
          </div>
        </>}

        {current.id === 'services' && <>
          <p className="muted">A service is one running part of the app: the website, an API, a database. Add each one the engine should watch.</p>
          <ul className="service-editor">{draft.services.map((s, i) => <li key={i} className="card-inset">
            <div className="service-editor-head"><b>Service {i + 1}</b>
              <button type="button" className="icon-btn" onClick={() => setDraft(removeService(draft, i))} aria-label={`Remove service ${i + 1}`}><Trash2 size={16} /></button></div>
            <div className="field-row">
              <Field label="Service name" error={show(`services.${i}.name`)}>
                <input value={s.name} onChange={e => setDraft(withService(draft, i, { name: e.target.value }))} placeholder="Checkout" />
              </Field>
              <Field label="What kind of part is it?">
                <select value={s.type} onChange={e => setDraft(withService(draft, i, { type: e.target.value }))}>
                  {SERVICE_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}: {t.hint}</option>)}
                </select>
              </Field>
            </div>
            <Field label={`Health check address${['database', 'queue', 'cache', 'external'].includes(s.type) ? ' (optional)' : ''}`}
              hint="A web address that answers when the service is working. The engine checks it every few seconds." error={show(`services.${i}.healthUrl`)}>
              <input value={s.healthUrl} onChange={e => setDraft(withService(draft, i, { healthUrl: e.target.value.trim() }))} placeholder="https://checkout.example.com/health" inputMode="url" />
            </Field>
            {s.id && <p className="tiny muted">ID: <code>{s.id}</code></p>}
          </li>)}</ul>
          <button type="button" className="btn btn-ghost" onClick={() => setDraft(addService(draft))}><Plus size={16} /> Add another service</button>
        </>}

        {current.id === 'connections' && <ConnectionsStep draft={draft} setDraft={setDraft} />}

        {current.id === 'monitoring' && <>
          <fieldset className="choice-group">
            <legend>How will the engine get data from this app?</legend>
            {show('telemetry') && <p className="field-error" role="alert">{errors.telemetry}</p>}
            <div className="choice-list">{TELEMETRY_METHODS.map(m => <label key={m.id} className={`choice wide ${draft.telemetry.method === m.id ? 'selected' : ''}`}>
              <input type="radio" name="telemetry" value={m.id} checked={draft.telemetry.method === m.id} onChange={() => setDraft({ ...draft, telemetry: { method: m.id } })} />
              <b>{m.label}</b><small>{m.hint}</small>
            </label>)}</div>
          </fieldset>
          {draft.telemetry.method === 'opentelemetry' && <div className="snippet">
            <p><b>Give this to the team running each service.</b> They set these settings on the service, and its data is matched to this app automatically, whatever cloud it runs on.</p>
            <CopyBlock text={otelSnippet(draft, draft.services[0])} label="Copy settings" />
          </div>}
          {draft.platform === 'on-prem' && <p className="callout"><CircleHelp size={18} /> Apps on your own servers usually sit behind a firewall. Run the small collector agent inside that network. It checks the services there and sends results out, so you don't need to open any ports.</p>}
        </>}

        {current.id === 'review' && <ReviewStep draft={draft} goTo={goTo} existingIds={existingIds} />}

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          {step > 0 && <button type="button" className="btn btn-ghost" onClick={back}>Back</button>}
          {step < STEPS.length - 1
            ? <button type="button" className="btn btn-primary" onClick={next}>Continue</button>
            : <button type="button" className="btn btn-primary" onClick={submit} disabled={saving}>{saving ? 'Onboarding…' : 'Onboard application'}</button>}
        </div>
      </section>

      <aside className="card onboard-preview" aria-label="Live preview">
        <h2>Preview</h2>
        <p className="preview-name">{draft.name || 'Your application'}</p>
        <p className="muted">{PLATFORMS.find(p => p.id === draft.platform)?.label || 'Platform not chosen'} · {draft.environment}</p>
        <MiniGraph services={draft.services} />
        <p className="tiny muted">{draft.services.filter(s => s.id).length} services · {draft.services.reduce((n, s) => n + s.dependsOn.length, 0)} connections</p>
      </aside>
    </div>
  </div>;
}

function Field({ label, hint, error, children }) {
  const id = `f${useId().replace(/:/g, '')}`;
  const child = React.cloneElement(children, { id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': `${id}-hint` });
  return <div className={`field ${error ? 'has-error' : ''}`}>
    <label htmlFor={id}>{label}</label>
    {child}
    <p id={`${id}-hint`} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>{error || hint}</p>
  </div>;
}

function ConnectionsStep({ draft, setDraft }) {
  const named = draft.services.filter(s => s.id);
  const cycle = findCycle(named);
  return <>
    <p className="muted">Tick what each service needs to work. If the Payments database stops, the engine then knows Payments and Checkout will feel it.</p>
    {named.length < 2 && <p className="callout">Add at least two services to draw connections. You can also skip this and add connections later.</p>}
    <ul className="deps-editor">{named.map(s => <li key={s.id} className="card-inset">
      <b>{s.name}</b> <span className="muted">needs:</span>
      <div className="chip-row">{named.filter(o => o.id !== s.id).map(o => {
        const on = s.dependsOn.includes(o.id);
        return <button key={o.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setDraft(toggleDependency(draft, s.id, o.id))}>{on && <Check size={14} />}{o.name}</button>;
      })}</div>
    </li>)}</ul>
    {cycle && <p className="callout warn">These services need each other in a loop: {cycle.join(' → ')}. That's allowed, but a failure in any of them will affect all of them.</p>}
  </>;
}

function ReviewStep({ draft, goTo, existingIds }) {
  const errors = validateAll(draft, existingIds);
  const stepHasErrors = id => Object.keys(validateStep(id, draft, existingIds)).length > 0;
  const platform = PLATFORMS.find(p => p.id === draft.platform);
  return <>
    <dl className="review-list">
      <div><dt>Name</dt><dd>{draft.name} <code>{draft.id}</code></dd><button type="button" className="text-link" onClick={() => goTo(0)}>Change</button></div>
      <div><dt>Runs on</dt><dd>{platform?.label || '—'}{draft.region && `, ${draft.region}`} ({draft.environment})</dd><button type="button" className="text-link" onClick={() => goTo(0)}>Change</button></div>
      <div><dt>Services</dt><dd>{draft.services.map(s => s.name).filter(Boolean).join(', ') || '—'}</dd><button type="button" className="text-link" onClick={() => goTo(1)}>Change</button></div>
      <div><dt>Data from</dt><dd>{TELEMETRY_METHODS.find(m => m.id === draft.telemetry.method)?.label}</dd><button type="button" className="text-link" onClick={() => goTo(3)}>Change</button></div>
    </dl>
    {Object.keys(errors).length > 0 && <p className="form-error" role="alert">Fix these steps first: {STEPS.filter(s => stepHasErrors(s.id)).map(s => s.title).join(', ')}.</p>}
    <h3>Onboarding file</h3>
    <p className="muted">This is the file the engine keeps for your app. You can also commit it to your onboarding repo.</p>
    <CopyBlock text={manifestYaml(draft)} label="Copy file" downloadName={`${draft.id || 'application'}-${draft.environment}.yaml`} />
  </>;
}

export function CopyBlock({ text, label = 'Copy', downloadName }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setCopied(false); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/yaml' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: downloadName });
    a.click(); URL.revokeObjectURL(url);
  }
  return <div className="copy-block">
    <pre><code>{text}</code></pre>
    <div className="copy-actions">
      <button type="button" className="btn btn-small" onClick={copy}><Copy size={14} /> {copied ? 'Copied' : label}</button>
      {downloadName && <button type="button" className="btn btn-small" onClick={download}><Download size={14} /> Download</button>}
    </div>
  </div>;
}

export function MiniGraph({ services }) {
  const { columns, edges } = layoutDependencyGraph(services);
  const names = Object.fromEntries(services.map(s => [s.id, s.name]));
  if (!columns.length) return <div className="mini-graph empty">Services you add appear here.</div>;
  const nodeW = 150, colW = 190, rowH = 58, w = Math.max(1, columns.length) * colW, h = Math.max(...columns.map(c => c.length)) * rowH + 8;
  const label = id => { const n = names[id] || id; return n.length > 19 ? `${n.slice(0, 18)}…` : n; };
  const pos = {};
  columns.forEach((col, ci) => col.forEach((id, ri) => { pos[id] = { x: ci * colW + 8, y: ri * rowH + 8 }; }));
  return <div className="mini-graph"><svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Dependency preview: ${edges.map(e => `${names[e.from]} needs ${names[e.to]}`).join(', ') || 'no connections yet'}`}>
    <defs><marker id="mini-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" className="mini-arrow" /></marker></defs>
    {edges.map(e => { const a = pos[e.from], b = pos[e.to]; return a && b && <path key={`${e.from}-${e.to}`} d={`M ${a.x + nodeW} ${a.y + 20} C ${a.x + nodeW + 24} ${a.y + 20}, ${b.x - 24} ${b.y + 20}, ${b.x - 2} ${b.y + 20}`} className="mini-edge" markerEnd="url(#mini-arrow)" />; })}
    {Object.entries(pos).map(([id, p]) => <g key={id} transform={`translate(${p.x} ${p.y})`} className="mini-node"><title>{names[id] || id}</title><rect width={nodeW} height="40" rx="10" /><text x={nodeW / 2} y="25" textAnchor="middle">{label(id)}</text></g>)}
  </svg></div>;
}

function SuccessView({ draft, result, onAnother }) {
  return <div className="page onboard-success">
    <div className="card success-card">
      <div className="success-mark" aria-hidden="true"><Check size={40} /></div>
      <h1>{draft.name} is onboarded</h1>
      <p>The engine now knows about {draft.services.length} {draft.services.length === 1 ? 'service' : 'services'}. The first health checks arrive within a few seconds.</p>
      {result.savedTo === 'browser' && <p className="callout warn">This app is saved in this browser only, because the engine can't be reached. It moves to the engine when it answers again. Download the onboarding file so you don't lose it.</p>}
      <h2>What happens next</h2>
      <ol className="next-steps">
        <li>The engine checks every health address every few seconds.</li>
        <li>Services without an address show as not checked, but stay on the map.</li>
        <li>If something stops responding, you see it on the blast map straight away.</li>
      </ol>
      <CopyBlock text={manifestYaml(draft)} label="Copy file" downloadName={`${draft.id}-${draft.environment}.yaml`} />
      <div className="form-actions">
        <a className="btn btn-primary" href={hrefFor('applications', result.app?.id || draft.id)}>Open {draft.name}</a>
        <button type="button" className="btn btn-ghost" onClick={onAnother}>Onboard another app</button>
      </div>
    </div>
  </div>;
}
