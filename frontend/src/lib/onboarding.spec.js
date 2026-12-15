import { describe, it, expect } from 'vitest';
import {
  slugify, emptyDraft, withName, withService, addService, removeService, toggleDependency, isValidUrl,
  findCycle, validateStep, sanitizeIdInput, validateAll, toManifest, toYaml, manifestYaml, otelSnippet, layoutDependencyGraph,
  PLATFORMS, ENVIRONMENTS, SERVICE_TYPES, TELEMETRY_METHODS, STEPS,
} from './onboarding.js';

const filled = () => {
  let d = withName(emptyDraft(), 'Online Store');
  d = { ...d, platform: 'aws' };
  d = withService(d, 0, { name: 'Checkout', healthUrl: 'https://checkout.example.com/health' });
  d = addService(d);
  d = withService(d, 1, { name: 'Payments DB', type: 'database' });
  return toggleDependency(d, 'checkout', 'payments-db');
};

describe('option lists', () => {
  it('covers every hosting target the product promises', () => {
    expect(PLATFORMS.map(p => p.id)).toEqual(['aws', 'azure', 'gcp', 'kubernetes', 'on-prem', 'other']);
  });
  it('has unique ids and plain-language hints everywhere', () => {
    for (const list of [PLATFORMS, ENVIRONMENTS, SERVICE_TYPES, TELEMETRY_METHODS, STEPS]) {
      expect(new Set(list.map(i => i.id)).size).toBe(list.length);
      list.forEach(i => expect((i.hint || i.help || '').length).toBeGreaterThan(5));
    }
  });
});

describe('slugify', () => {
  it.each([
    ['Online Store', 'online-store'],
    ['  Café Payments!! ', 'cafe-payments'],
    ['A__B--C', 'a-b-c'],
    ['', ''],
    [undefined, ''],
  ])('%s → %s', (input, out) => expect(slugify(input)).toBe(out));
  it('caps length at 48 characters', () => expect(slugify('x'.repeat(80))).toHaveLength(48));
});

describe('sanitizeIdInput', () => {
  it('keeps a trailing dash while typing but cleans everything else', () => {
    expect(sanitizeIdInput('Shop ')).toBe('shop-');
    expect(sanitizeIdInput('--My  App')).toBe('my-app');
  });
});

describe('draft editing', () => {
  it('fills the app ID from the name until the ID is edited by hand', () => {
    let d = withName(emptyDraft(), 'Customer Portal');
    expect(d.id).toBe('customer-portal');
    d = { ...d, id: 'portal', idEdited: true };
    expect(withName(d, 'Something Else').id).toBe('portal');
  });
  it('derives a service ID from its name', () => {
    expect(withService(emptyDraft(), 0, { name: 'Stock Levels' }).services[0].id).toBe('stock-levels');
  });
  it('keeps connections pointing at a renamed service', () => {
    let d = filled();
    d = withService(d, 1, { name: 'Ledger' });
    expect(d.services[0].dependsOn).toEqual(['ledger']);
  });
  it('removes a service and every connection to it', () => {
    const d = removeService(filled(), 1);
    expect(d.services).toHaveLength(1);
    expect(d.services[0].dependsOn).toEqual([]);
  });
  it('always keeps one service row', () => {
    expect(removeService(emptyDraft(), 0).services).toHaveLength(1);
  });
  it('toggles connections on and off and ignores self-connections', () => {
    let d = filled();
    expect(d.services[0].dependsOn).toEqual(['payments-db']);
    d = toggleDependency(d, 'checkout', 'payments-db');
    expect(d.services[0].dependsOn).toEqual([]);
    expect(toggleDependency(d, 'checkout', 'checkout')).toBe(d);
  });
});

describe('isValidUrl', () => {
  it.each([
    ['https://a.example.com/health', true], ['http://10.0.0.1:8080/health', true],
    ['ftp://a.example.com', false], ['not a url', false], ['', false], [undefined, false],
  ])('%s → %s', (v, ok) => expect(isValidUrl(v)).toBe(ok));
});

describe('findCycle', () => {
  it('returns null when there is no loop', () => expect(findCycle(filled().services)).toBeNull());
  it('finds a loop', () => {
    const services = [{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['c'] }, { id: 'c', dependsOn: ['a'] }];
    expect(findCycle(services)).toEqual(['a', 'b', 'c', 'a']);
  });
  it('ignores connections to unknown services', () => expect(findCycle([{ id: 'a', dependsOn: ['ghost'] }])).toBeNull());
});

describe('validation', () => {
  it('blocks an empty About step with a reason for each field', () => {
    const e = validateStep('about', emptyDraft());
    expect(Object.keys(e).sort()).toEqual(['id', 'name', 'platform']);
  });
  it('rejects badly formed and duplicate IDs', () => {
    const d = { ...filled(), id: 'Bad ID', idEdited: true };
    expect(validateStep('about', d).id).toMatch(/lowercase/);
    expect(validateStep('about', filled(), ['online-store']).id).toMatch(/already uses/);
  });
  it('needs a health address for websites, APIs and workers but not databases', () => {
    let d = withService(emptyDraft(), 0, { name: 'Web', type: 'website' });
    expect(validateStep('services', d)['services.0.healthUrl']).toBeTruthy();
    d = withService(d, 0, { type: 'database' });
    expect(validateStep('services', d)).toEqual({});
  });
  it('rejects malformed health addresses even when optional', () => {
    const d = withService(emptyDraft(), 0, { name: 'DB', type: 'database', healthUrl: 'db.local' });
    expect(validateStep('services', d)['services.0.healthUrl']).toMatch(/http/);
  });
  it('catches unnamed and duplicate services', () => {
    let d = addService(withService(emptyDraft(), 0, { name: 'API', healthUrl: 'https://x.io' }));
    expect(validateStep('services', d)['services.1.name']).toMatch(/Name/);
    d = withService(d, 1, { name: 'api', healthUrl: 'https://y.io' });
    expect(validateStep('services', d)['services.1.name']).toMatch(/same name/);
  });
  it('requires a known telemetry method', () => {
    expect(validateStep('monitoring', { ...filled(), telemetry: { method: 'smoke-signals' } }).telemetry).toBeTruthy();
  });
  it('passes a complete draft', () => expect(validateAll(filled())).toEqual({}));
});

describe('manifest', () => {
  it('produces the registry document', () => {
    expect(toManifest(filled())).toEqual({
      apiVersion: 'blast-radius/v1', kind: 'Application',
      metadata: { id: 'online-store', name: 'Online Store', environment: 'production' },
      hosting: { platform: 'aws' },
      telemetry: { method: 'opentelemetry' },
      services: [
        { id: 'checkout', name: 'Checkout', type: 'api', healthUrl: 'https://checkout.example.com/health', dependsOn: ['payments-db'] },
        { id: 'payments-db', name: 'Payments DB', type: 'database', dependsOn: [] },
      ],
    });
  });
  it('includes optional fields only when filled in', () => {
    const m = toManifest({ ...filled(), team: ' Commerce ', description: 'Shop', region: 'af-south-1' });
    expect(m.metadata.team).toBe('Commerce');
    expect(m.metadata.description).toBe('Shop');
    expect(m.hosting.region).toBe('af-south-1');
  });
  it('writes readable YAML with quoting where needed', () => {
    const yaml = toYaml({ a: 'plain', b: 'yes', c: '8080', d: 'has: colon', e: [], f: ['x'], g: [{ id: 'one', list: [] }] });
    expect(yaml).toContain('a: plain');
    expect(yaml).toContain('b: "yes"');
    expect(yaml).toContain('c: "8080"');
    expect(yaml).toContain('d: "has: colon"');
    expect(yaml).toContain('e: []');
    expect(yaml).toContain('f:\n  - x');
    expect(yaml).toContain('- id: one\n    list: []');
  });
  it('heads the file with where to save it', () => {
    const y = manifestYaml(filled());
    expect(y.startsWith('# Onboarding file for Online Store\n# Save as apps/online-store/production.yaml')).toBe(true);
    expect(y).toContain('healthUrl: "https://checkout.example.com/health"');
  });
  it('gives each service OpenTelemetry settings tied to the app', () => {
    const s = otelSnippet(filled(), filled().services[0]);
    expect(s).toContain('OTEL_SERVICE_NAME=checkout');
    expect(s).toContain('madlanga.app.id=online-store');
    expect(s).toContain('deployment.environment=production');
  });
});

describe('layoutDependencyGraph', () => {
  it('puts callers left of what they need', () => {
    const { columns, edges } = layoutDependencyGraph(filled().services);
    expect(columns).toEqual([['checkout'], ['payments-db']]);
    expect(edges).toEqual([{ from: 'checkout', to: 'payments-db' }]);
  });
  it('survives loops and unnamed rows', () => {
    const { columns } = layoutDependencyGraph([{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }, { id: '', dependsOn: [] }]);
    expect(columns.flat().sort()).toEqual(['a', 'b']);
  });
});
