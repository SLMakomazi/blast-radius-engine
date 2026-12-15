import { describe, it, expect, vi } from 'vitest';
import { createApi, fromManifest, ApiError, REGISTRY_KEY } from './api.js';
import { toManifest, withName, emptyDraft } from './onboarding.js';

const manifest = toManifest({ ...withName(emptyDraft(), 'Billing'), platform: 'gcp', services: [{ id: 'api', name: 'API', type: 'api', healthUrl: 'https://b.io/h', dependsOn: [] }] });
const json = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body });
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };

describe('fromManifest', () => {
  it('flattens the manifest for the screens', () => {
    expect(fromManifest(manifest, { source: 'x' })).toMatchObject({ id: 'billing', name: 'Billing', platform: 'gcp', source: 'x', services: [{ id: 'api', dependsOn: [] }] });
  });
  it('fills defaults for missing optional parts', () => {
    const app = fromManifest({ metadata: { id: 'a', name: 'A', environment: 'production' } });
    expect(app).toMatchObject({ platform: 'other', team: '', telemetry: { method: 'health-only' }, services: [] });
  });
});

describe('createApi', () => {
  it('lists applications from the registry endpoint', async () => {
    const fetchImpl = vi.fn(() => json([manifest]));
    const api = createApi({ baseUrl: 'http://e', fetchImpl, storage: memory() });
    const r = await api.listApplications();
    expect(fetchImpl).toHaveBeenCalledWith('http://e/api/v1/applications', undefined);
    expect(r).toMatchObject({ source: 'server', items: [{ id: 'billing', source: 'server' }] });
  });
  it('accepts already-flat application objects from the server', async () => {
    const api = createApi({ fetchImpl: () => json([{ id: 'flat', name: 'Flat', services: [] }]), storage: memory() });
    expect((await api.listApplications()).items[0]).toMatchObject({ id: 'flat', source: 'server' });
  });
  it('falls back to the browser registry when the endpoint does not exist yet', async () => {
    const storage = memory();
    const api = createApi({ fetchImpl: () => json({}, 404), storage });
    expect(await api.createApplication(manifest)).toMatchObject({ savedTo: 'browser', app: { id: 'billing' } });
    expect(JSON.parse(storage.getItem(REGISTRY_KEY))).toHaveLength(1);
    expect(await api.listApplications()).toMatchObject({ source: 'browser', items: [{ id: 'billing' }] });
  });
  it('falls back when the engine cannot be reached at all', async () => {
    const api = createApi({ fetchImpl: () => Promise.reject(new TypeError('Failed to fetch')), storage: memory() });
    expect((await api.listApplications()).source).toBe('browser');
  });
  it('surfaces real server errors instead of hiding them', async () => {
    const api = createApi({ fetchImpl: () => json({}, 500), storage: memory() });
    await expect(api.listApplications()).rejects.toThrow(/HTTP 500/);
    await expect(api.createApplication(manifest)).rejects.toBeInstanceOf(ApiError);
  });
  it('posts manifests as JSON', async () => {
    const fetchImpl = vi.fn(() => json(manifest, 201));
    const r = await createApi({ fetchImpl, storage: memory() }).createApplication(manifest);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/v1/applications');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(manifest);
    expect(r).toMatchObject({ savedTo: 'server', app: { id: 'billing' } });
  });
  it('keeps the submitted manifest when the server replies without a body', async () => {
    const r = await createApi({ fetchImpl: () => Promise.resolve({ ok: true, status: 204 }), storage: memory() }).createApplication(manifest);
    expect(r.app.id).toBe('billing');
  });
  it('shows the reason the engine gives for refusing an app', async () => {
    const api = createApi({ fetchImpl: () => json({ code: 'APPLICATION_EXISTS', message: 'Another app already uses the ID billing.' }, 409), storage: memory() });
    await expect(api.createApplication(manifest)).rejects.toThrow('Another app already uses the ID billing.');
  });
  it('moves apps saved in the browser to the engine once it answers', async () => {
    const storage = memory();
    await createApi({ fetchImpl: () => json({}, 404), storage }).createApplication(manifest);
    const stored = [];
    const fetchImpl = vi.fn((url, init) => {
      if (init?.method === 'POST') { stored.push(JSON.parse(init.body)); return json(stored[0], 201); }
      return json(stored);
    });
    const r = await createApi({ fetchImpl, storage }).listApplications();
    expect(stored).toEqual([manifest]);
    expect(r.items).toMatchObject([{ id: 'billing', source: 'server' }]);
    expect(JSON.parse(storage.getItem(REGISTRY_KEY))).toEqual([]);
  });
  it('keeps an app in the browser when the engine refuses it', async () => {
    const storage = memory();
    await createApi({ fetchImpl: () => json({}, 404), storage }).createApplication(manifest);
    const api = createApi({ fetchImpl: (url, init) => init?.method === 'POST' ? json({ code: 'X', message: 'no' }, 400) : json([]), storage });
    expect((await api.listApplications()).items).toMatchObject([{ id: 'billing', source: 'browser' }]);
    expect(JSON.parse(storage.getItem(REGISTRY_KEY))).toHaveLength(1);
  });
  it('replaces an app with the same ID in the browser registry', async () => {
    const storage = memory();
    const api = createApi({ fetchImpl: () => json({}, 404), storage });
    await api.createApplication(manifest); await api.createApplication(manifest);
    expect(JSON.parse(storage.getItem(REGISTRY_KEY))).toHaveLength(1);
  });
  it('ignores a corrupted browser registry', async () => {
    const storage = memory(); storage.setItem(REGISTRY_KEY, '{oops');
    expect((await createApi({ fetchImpl: () => json({}, 404), storage }).listApplications()).items).toEqual([]);
    storage.setItem(REGISTRY_KEY, '{"not":"a list"}');
    expect((await createApi({ fetchImpl: () => json({}, 404), storage }).listApplications()).items).toEqual([]);
  });
  it('removes browser apps locally and server apps with DELETE', async () => {
    const storage = memory();
    const fetchImpl = vi.fn(() => json({}, 404));
    const api = createApi({ fetchImpl, storage });
    await api.createApplication(manifest);
    await api.removeApplication('billing');
    expect(JSON.parse(storage.getItem(REGISTRY_KEY))).toEqual([]);
    fetchImpl.mockImplementation(() => Promise.resolve({ ok: true, status: 204 }));
    await api.removeApplication('server app');
    expect(fetchImpl).toHaveBeenLastCalledWith('/api/v1/applications/server%20app', { method: 'DELETE' });
  });
  it('calls the incident endpoints', async () => {
    const fetchImpl = vi.fn(() => json([]));
    const api = createApi({ fetchImpl, storage: memory() });
    await api.listIncidents('ACTIVE'); await api.listIncidents(); await api.getIncident('i1'); await api.listDiagnoses('i1'); await api.runDiagnosis('i1');
    expect(fetchImpl.mock.calls.map(c => [c[0], c[1]?.method])).toEqual([
      ['/api/v1/blast-radius/incidents?status=ACTIVE', undefined], ['/api/v1/blast-radius/incidents', undefined],
      ['/api/v1/blast-radius/incidents/i1', undefined], ['/api/v1/blast-radius/incidents/i1/diagnoses', undefined],
      ['/api/v1/blast-radius/incidents/i1/diagnosis', 'POST'],
    ]);
  });
});
