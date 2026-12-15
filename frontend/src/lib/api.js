// One place for every network call. Demo mode and a browser-only registry keep the UI usable before the backend grows.
import { DEMO_APPS, DEMO_DIAGNOSIS, demoIncidents } from './demo-data.js';

export const REGISTRY_KEY = 'blast-radius.applications.v1';

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Converts a stored manifest into the flat shape the screens use. */
export function fromManifest(manifest, extra = {}) {
  return {
    id: manifest.metadata.id,
    name: manifest.metadata.name,
    environment: manifest.metadata.environment,
    team: manifest.metadata.team || '',
    description: manifest.metadata.description || '',
    platform: manifest.hosting?.platform || 'other',
    region: manifest.hosting?.region || '',
    telemetry: manifest.telemetry || { method: 'health-only' },
    services: (manifest.services || []).map(s => ({ ...s, healthUrl: s.healthUrl || '', dependsOn: s.dependsOn || [] })),
    ...extra,
  };
}

function memoryStorage() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k) };
}

export function createApi({
  baseUrl = '', demo = false, fetchImpl = (...args) => globalThis.fetch(...args),
  storage = globalThis.localStorage ?? memoryStorage(), now = () => Date.now(),
} = {}) {
  const readLocal = () => {
    try { const v = JSON.parse(storage.getItem(REGISTRY_KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch { return []; }
  };
  const writeLocal = apps => storage.setItem(REGISTRY_KEY, JSON.stringify(apps));

  async function request(path, init) {
    const res = await fetchImpl(`${baseUrl}${path}`, init);
    if (!res.ok) throw new ApiError(`The engine answered with HTTP ${res.status} for ${path}`, res.status);
    return res.status === 204 ? null : res.json();
  }
  const missing = e => e instanceof ApiError ? [404, 405, 501].includes(e.status) : true;

  async function listApplications() {
    if (demo) return { items: [...DEMO_APPS.map(a => ({ ...a, source: 'demo' })), ...readLocal()], source: 'demo' };
    try {
      const data = await request('/api/v1/applications');
      return { items: data.map(m => (m.metadata ? fromManifest(m, { source: 'server' }) : { ...m, source: 'server' })), source: 'server' };
    } catch (e) {
      if (!missing(e)) throw e;
      return { items: readLocal(), source: 'browser' };
    }
  }

  async function createApplication(manifest) {
    const saveLocally = () => {
      const app = fromManifest(manifest, { source: 'browser', createdAt: new Date(now()).toISOString() });
      writeLocal([...readLocal().filter(a => a.id !== app.id), app]);
      return { app, savedTo: 'browser' };
    };
    if (demo) return saveLocally();
    try {
      const saved = await request('/api/v1/applications', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(manifest),
      });
      return { app: saved?.metadata ? fromManifest(saved, { source: 'server' }) : fromManifest(manifest, { source: 'server' }), savedTo: 'server' };
    } catch (e) {
      if (!missing(e)) throw e;
      return saveLocally();
    }
  }

  async function removeApplication(id) {
    const local = readLocal();
    if (local.some(a => a.id === id)) { writeLocal(local.filter(a => a.id !== id)); return; }
    if (demo) throw new ApiError('Sample applications cannot be removed.', 400);
    await request(`/api/v1/applications/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async function listIncidents(status) {
    if (demo) return demoIncidents(now()).filter(i => !status || i.status === status);
    return request(`/api/v1/blast-radius/incidents${status ? `?status=${status}` : ''}`);
  }

  async function getIncident(id) {
    if (demo) {
      const found = demoIncidents(now()).find(i => i.id === id);
      if (!found) throw new ApiError('Incident not found', 404);
      return found;
    }
    return request(`/api/v1/blast-radius/incidents/${id}`);
  }

  async function listDiagnoses(id) {
    if (demo) return [];
    return request(`/api/v1/blast-radius/incidents/${id}/diagnoses`);
  }

  async function runDiagnosis(id) {
    if (demo) return { ...DEMO_DIAGNOSIS, diagnosisId: `demo-${id}` };
    return request(`/api/v1/blast-radius/incidents/${id}/diagnosis`, { method: 'POST' });
  }

  return { mode: demo ? 'demo' : 'live', listApplications, createApplication, removeApplication, listIncidents, getIncident, listDiagnoses, runDiagnosis };
}

export const api = createApi({
  baseUrl: import.meta.env?.VITE_API_BASE_URL ?? '',
  demo: import.meta.env?.VITE_DEMO_MODE === 'true',
});
