import { DEMO_APPS, demoIncidents } from '../lib/demo-data.js';
export const NOW = Date.parse('2026-12-15T10:00:00Z');
export const apps = DEMO_APPS;
export const incidents = () => demoIncidents(NOW);
export const activeIncident = () => incidents().find(i => i.status === 'ACTIVE');
export const resolvedIncident = () => incidents().find(i => i.status === 'RESOLVED');

/** A fake api object with the same surface as createApi(). */
export function fakeApi(overrides = {}) {
  const all = incidents();
  return {
    mode: 'live',
    listApplications: async () => ({ items: apps, source: 'server' }),
    createApplication: async m => ({ app: { id: m.metadata.id }, savedTo: 'server' }),
    removeApplication: async () => {},
    listIncidents: async status => all.filter(i => !status || i.status === status),
    getIncident: async id => all.find(i => i.id === id),
    listDiagnoses: async () => [],
    runDiagnosis: async id => ({ diagnosisId: `d-${id}`, provider: 'test', model: 'm', summary: 'Database stopped.', probableCause: 'Unavailable.', immediateActions: ['Restart it'], mediumTermActions: [], strategicActions: [], limitations: ['Test only'] }),
    ...overrides,
  };
}
