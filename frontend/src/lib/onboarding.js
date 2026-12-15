// Pure helpers for the application onboarding wizard. No React, no network.

export const PLATFORMS = [
  { id: 'aws', label: 'Amazon Web Services', short: 'AWS', hint: 'EC2, ECS, EKS, Lambda' },
  { id: 'azure', label: 'Microsoft Azure', short: 'Azure', hint: 'AKS, App Service, VMs' },
  { id: 'gcp', label: 'Google Cloud', short: 'Google Cloud', hint: 'GKE, Cloud Run, Compute Engine' },
  { id: 'kubernetes', label: 'Kubernetes (any)', short: 'Kubernetes', hint: 'Any cluster, any provider' },
  { id: 'on-prem', label: 'On-premises servers', short: 'On-premises', hint: 'Your own data centre or office' },
  { id: 'other', label: 'Somewhere else', short: 'Other', hint: 'Any host the engine can reach' },
];

export const ENVIRONMENTS = [
  { id: 'production', label: 'Production', hint: 'Real customers use it' },
  { id: 'staging', label: 'Staging', hint: 'Final checks before release' },
  { id: 'development', label: 'Development', hint: 'For building and testing' },
];

export const SERVICE_TYPES = [
  { id: 'website', label: 'Website', hint: 'Pages people open in a browser' },
  { id: 'api', label: 'API', hint: 'Answers requests from other software' },
  { id: 'worker', label: 'Background worker', hint: 'Runs jobs behind the scenes' },
  { id: 'database', label: 'Database', hint: 'Stores the data' },
  { id: 'queue', label: 'Message queue', hint: 'Passes messages between services' },
  { id: 'cache', label: 'Cache', hint: 'Keeps quick copies of data' },
  { id: 'external', label: 'Outside service', hint: 'A provider you do not run, e.g. payments' },
];

export const TELEMETRY_METHODS = [
  { id: 'opentelemetry', label: 'OpenTelemetry', hint: 'Recommended. Sends logs, metrics and request traces from any language or cloud.' },
  { id: 'prometheus', label: 'Prometheus metrics', hint: 'Use when the services already expose a /metrics page.' },
  { id: 'health-only', label: 'Health checks only', hint: 'Quickest start. The engine only checks whether each service answers.' },
];

export const STEPS = [
  { id: 'about', title: 'About the app', help: 'Name it and say where it runs.' },
  { id: 'services', title: 'Its services', help: 'List the parts that make up the app.' },
  { id: 'connections', title: 'Connections', help: 'Show which parts need which.' },
  { id: 'monitoring', title: 'Monitoring', help: 'Choose how the engine receives data.' },
  { id: 'review', title: 'Review', help: 'Check everything, then onboard.' },
];

export function slugify(value = '') {
  return String(value)
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

/** Like slugify, but keeps a trailing dash so people can keep typing "shop-2". */
export function sanitizeIdInput(value = '') {
  return String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 48);
}

export function emptyService() {
  return { id: '', name: '', type: 'api', healthUrl: '', dependsOn: [] };
}

export function emptyDraft() {
  return {
    name: '', id: '', idEdited: false, team: '', description: '',
    environment: 'production', platform: '', region: '',
    services: [emptyService()],
    telemetry: { method: 'opentelemetry' },
  };
}

/** Keep the app ID following the name until someone edits the ID by hand. */
export function withName(draft, name) {
  return { ...draft, name, id: draft.idEdited ? draft.id : slugify(name) };
}

export function withService(draft, index, patch) {
  const services = draft.services.map((s, i) => {
    if (i !== index) return s;
    const next = { ...s, ...patch };
    if ('name' in patch && !('id' in patch)) next.id = slugify(patch.name);
    return next;
  });
  // If a service ID changed, keep other services' connections pointing at it.
  const before = draft.services[index]?.id, after = services[index]?.id;
  if (before && after && before !== after) {
    services.forEach((s, i) => { if (i !== index) s.dependsOn = s.dependsOn.map(d => d === before ? after : d); });
  }
  return { ...draft, services };
}

export function addService(draft) {
  return { ...draft, services: [...draft.services, emptyService()] };
}

export function removeService(draft, index) {
  const removed = draft.services[index]?.id;
  const services = draft.services.filter((_, i) => i !== index)
    .map(s => ({ ...s, dependsOn: s.dependsOn.filter(d => d !== removed) }));
  return { ...draft, services: services.length ? services : [emptyService()] };
}

export function toggleDependency(draft, serviceId, dependencyId) {
  if (serviceId === dependencyId) return draft;
  return {
    ...draft,
    services: draft.services.map(s => {
      if (s.id !== serviceId) return s;
      const has = s.dependsOn.includes(dependencyId);
      return { ...s, dependsOn: has ? s.dependsOn.filter(d => d !== dependencyId) : [...s.dependsOn, dependencyId] };
    }),
  };
}

export function isValidUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch { return false; }
}

/** Returns a cycle as a list of service IDs, or null. Cycles are allowed but worth a warning. */
export function findCycle(services) {
  const deps = new Map(services.map(s => [s.id, s.dependsOn || []]));
  const state = new Map();
  const stack = [];
  function visit(id) {
    if (state.get(id) === 'done') return null;
    if (state.get(id) === 'visiting') return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, 'visiting'); stack.push(id);
    for (const d of deps.get(id) || []) {
      if (!deps.has(d)) continue;
      const found = visit(d);
      if (found) return found;
    }
    stack.pop(); state.set(id, 'done');
    return null;
  }
  for (const s of services) { const c = visit(s.id); if (c) return c; }
  return null;
}

/** Errors that block the given step. Keys are field paths, values are plain sentences. */
export function validateStep(stepId, draft, existingIds = []) {
  const errors = {};
  if (stepId === 'about') {
    if (!draft.name.trim()) errors.name = 'Give the app a name people will recognise.';
    if (!draft.id) errors.id = 'The app ID is needed. It fills in from the name.';
    else if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(draft.id)) errors.id = 'Use lowercase letters, numbers and dashes only.';
    else if (existingIds.includes(draft.id)) errors.id = 'Another app already uses this ID. Pick a different one.';
    if (!draft.platform) errors.platform = 'Choose where the app runs.';
  }
  if (stepId === 'services') {
    const seen = new Set();
    draft.services.forEach((s, i) => {
      if (!s.name.trim()) errors[`services.${i}.name`] = 'Name this service.';
      else if (seen.has(s.id)) errors[`services.${i}.name`] = 'Two services have the same name.';
      seen.add(s.id);
      if (s.type !== 'external' && s.type !== 'database' && s.type !== 'queue' && s.type !== 'cache' && !s.healthUrl)
        errors[`services.${i}.healthUrl`] = 'Add the address the engine should check, for example https://shop.example.com/health.';
      else if (s.healthUrl && !isValidUrl(s.healthUrl))
        errors[`services.${i}.healthUrl`] = 'This must be a full web address starting with http:// or https://.';
    });
  }
  if (stepId === 'monitoring') {
    if (!TELEMETRY_METHODS.some(m => m.id === draft.telemetry?.method)) errors.telemetry = 'Choose how data reaches the engine.';
  }
  return errors;
}

export function validateAll(draft, existingIds = []) {
  return STEPS.reduce((all, step) => ({ ...all, ...validateStep(step.id, draft, existingIds) }), {});
}

/** The registry document that onboarding produces. This is what the backend stores. */
export function toManifest(draft) {
  return {
    apiVersion: 'blast-radius/v1',
    kind: 'Application',
    metadata: {
      id: draft.id,
      name: draft.name.trim(),
      environment: draft.environment,
      ...(draft.team.trim() ? { team: draft.team.trim() } : {}),
      ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
    },
    hosting: { platform: draft.platform, ...(draft.region.trim() ? { region: draft.region.trim() } : {}) },
    telemetry: { method: draft.telemetry.method },
    services: draft.services.map(s => ({
      id: s.id,
      name: s.name.trim(),
      type: s.type,
      ...(s.healthUrl ? { healthUrl: s.healthUrl } : {}),
      dependsOn: [...s.dependsOn],
    })),
  };
}

/** The onboarding file for an app already in the dashboard's flat shape. */
export function manifestOf(app) {
  return {
    apiVersion: 'blast-radius/v1', kind: 'Application',
    metadata: {
      id: app.id, name: app.name, environment: app.environment,
      ...(app.team ? { team: app.team } : {}), ...(app.description ? { description: app.description } : {}),
    },
    hosting: { platform: app.platform, ...(app.region ? { region: app.region } : {}) },
    telemetry: { method: app.telemetry?.method || 'health-only' },
    services: app.services.map(s => ({ id: s.id, name: s.name, type: s.type, ...(s.healthUrl ? { healthUrl: s.healthUrl } : {}), dependsOn: s.dependsOn })),
  };
}

function yamlScalar(value) {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const s = String(value);
  return /^[a-zA-Z0-9][a-zA-Z0-9 ._/-]*$/.test(s) && !/^(true|false|null|yes|no|on|off|~)$/i.test(s) && !/^\d/.test(s)
    ? s : JSON.stringify(s);
}

/** Minimal YAML writer for the manifest shape (objects, arrays of scalars/objects, scalars). */
export function toYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (!value.length) return ' []';
    return value.map(item => {
      if (item && typeof item === 'object') {
        const body = toYaml(item, indent + 2).replace(/^\n/, '').replace(/^ +/, '');
        return `\n${pad}- ${body}`;
      }
      return `\n${pad}- ${yamlScalar(item)}`;
    }).join('');
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => {
      if (Array.isArray(v)) return `\n${pad}${k}:${toYaml(v, indent + 2)}`;
      if (v && typeof v === 'object') return `\n${pad}${k}:${toYaml(v, indent + 2)}`;
      return `\n${pad}${k}: ${yamlScalar(v)}`;
    }).join('');
  }
  return ` ${yamlScalar(value)}`;
}

export function manifestYaml(draft) {
  return `# Onboarding file for ${draft.name.trim() || 'this app'}\n# Save as apps/${draft.id || 'app-id'}/${draft.environment}.yaml in your onboarding repo.`
    + toYaml(toManifest(draft)) + '\n';
}

/** Environment variables each service sets so its telemetry is matched to this app. */
export function otelSnippet(draft, service) {
  return [
    `OTEL_SERVICE_NAME=${service?.id || 'service-id'}`,
    `OTEL_RESOURCE_ATTRIBUTES=deployment.environment=${draft.environment},madlanga.app.id=${draft.id || 'app-id'}`,
    'OTEL_EXPORTER_OTLP_ENDPOINT=https://<your-engine-intake>:4318',
  ].join('\n');
}

/** Columns for a left-to-right preview: things nothing depends on sit on the left. */
export function layoutDependencyGraph(services) {
  const ids = services.map(s => s.id).filter(Boolean);
  const deps = new Map(services.filter(s => s.id).map(s => [s.id, s.dependsOn.filter(d => ids.includes(d) && d !== s.id)]));
  const depth = new Map();
  function level(id, seen = new Set()) {
    if (depth.has(id)) return depth.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    const parents = [...deps.entries()].filter(([, d]) => d.includes(id)).map(([p]) => p);
    const value = parents.length ? Math.max(...parents.map(p => level(p, new Set(seen)) + 1)) : 0;
    depth.set(id, value);
    return value;
  }
  ids.forEach(id => level(id));
  const columns = [];
  ids.forEach(id => { const d = depth.get(id) || 0; (columns[d] ||= []).push(id); });
  const edges = [...deps.entries()].flatMap(([from, list]) => list.map(to => ({ from, to })));
  return { columns: columns.filter(Boolean), edges };
}
