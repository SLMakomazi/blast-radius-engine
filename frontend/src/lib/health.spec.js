import { describe, it, expect } from 'vitest';
import { serviceStatuses, worstStatus, healthScore, countByStatus, scoreMood, headline, timeAgo, duration, displayName, STATUS } from './health.js';
import { apps, incidents, activeIncident, NOW } from '../test/fixtures.js';

const store = apps.find(a => a.id === 'online-store');

describe('serviceStatuses', () => {
  it('marks origin, observed and at-risk services from the active incident', () => {
    expect(serviceStatuses(store, incidents())).toEqual({
      'storefront-web': 'risk', 'catalog-api': 'ok', 'checkout-api': 'affected',
      'payments-api': 'affected', 'inventory-api': 'ok', 'payments-db': 'down',
    });
  });
  it('ignores resolved incidents and other apps', () => {
    const portal = apps.find(a => a.id === 'customer-portal');
    expect(Object.values(serviceStatuses(portal, incidents())).every(s => s === 'ok')).toBe(true);
  });
  it('ignores incidents from another environment', () => {
    const staging = { ...store, environment: 'staging' };
    expect(worstStatus(serviceStatuses(staging, incidents()))).toBe('ok');
  });
  it('treats an origin without availability proof as having problems, not down', () => {
    const i = activeIncident();
    i.analysis.impacts[0].evidence = [{ kind: 'SYMPTOM', family: 'LOG', signal: 'ERROR log' }];
    i.originComponent = null;
    expect(serviceStatuses(store, [i])['payments-db']).toBe('affected');
  });
  it('maps UNKNOWN impacts to not enough data', () => {
    const i = activeIncident();
    i.analysis.impacts[3].state = 'UNKNOWN';
    expect(serviceStatuses(store, [i])['storefront-web']).toBe('unknown');
  });
});

describe('health checks', () => {
  const check = (serviceId, state) => ({ serviceId, state, checkedAt: '2026-12-15T10:00:00Z', message: 'm' });
  const app = { id: 'a', name: 'A', environment: 'development', services: [
    { id: 'web', healthUrl: 'https://a.io/', dependsOn: [] }, { id: 'api', healthUrl: 'https://a.io/h', dependsOn: [] }, { id: 'db', healthUrl: '', dependsOn: [] }] };

  it('never shows green without a successful check', () => {
    expect(serviceStatuses(app)).toEqual({ web: 'unknown', api: 'unknown', db: 'unwatched' });
    expect(healthScore([app], [])).toBeNull();
    expect(headline([app], []).title).toBe('No health results yet.');
  });
  it('follows the latest checks', () => {
    const checked = { ...app, checks: [check('web', 'UP'), check('api', 'DOWN')] };
    expect(serviceStatuses(checked)).toEqual({ web: 'ok', api: 'down', db: 'unwatched' });
    expect(healthScore([checked], [])).toBe(50);
    expect(headline([checked], [])).toMatchObject({ tone: 'down', title: '1 service is not responding.' });
  });
  it('does not say all clear while a service cannot be checked', () => {
    const partly = { ...app, checks: [check('web', 'UP'), check('api', 'UNKNOWN')] };
    expect(headline([partly], [])).toMatchObject({ tone: 'unknown', title: 'No problems found, but some services could not be checked.' });
    expect(headline([{ ...app, checks: [check('web', 'UP'), check('api', 'UP')] }], []).tone).toBe('ok');
  });
});

describe('scores', () => {
  it('worstStatus picks the most serious', () => {
    expect(worstStatus({ a: 'ok', b: 'risk', c: 'down' })).toBe('down');
    expect(worstStatus({ a: 'ok', b: 'unwatched' })).toBe('ok');
    expect(worstStatus({ a: 'unwatched' })).toBe('unwatched');
    expect(worstStatus({})).toBe('unknown');
  });
  it('healthScore is the share of services with no reported problem', () => {
    expect(healthScore(apps, incidents())).toBe(69); // 9 of 13
    expect(healthScore(apps, [])).toBe(100);
    expect(healthScore([], [])).toBeNull();
  });
  it('countByStatus adds up to every service', () => {
    const c = countByStatus(apps, incidents());
    expect(c).toEqual({ ok: 9, risk: 1, affected: 2, down: 1, unknown: 0, unwatched: 0 });
  });
  it('has no mood without data', () => expect(scoreMood(null)).toEqual({ tone: 'unknown', word: 'No data yet' }));
  it.each([[100, 'ok'], [95, 'ok'], [80, 'risk'], [40, 'down']])('scoreMood(%i) → %s', (s, tone) => expect(scoreMood(s).tone).toBe(tone));
  it('every status has a label and a plain meaning', () => {
    Object.values(STATUS).forEach(s => { expect(s.label).toBeTruthy(); expect(s.meaning.length).toBeGreaterThan(20); });
  });
});

describe('headline', () => {
  it('explains an outage in one sentence using human names', () => {
    const h = headline(apps, incidents());
    expect(h.tone).toBe('down');
    expect(h.title).toBe('Payments database in Online Store has stopped working.');
    expect(h.detail).toBe('2 services that rely on it are already having problems and 1 more could be affected.');
    expect(h.incidentId).toBe(activeIncident().id);
  });
  it('says all clear when nothing is open', () => {
    const h = headline(apps, []);
    expect(h.tone).toBe('ok');
    expect(h.detail).toBe('The engine is watching 3 applications and 13 services.');
  });
  it('invites onboarding when nothing is watched', () => expect(headline([], []).title).toMatch(/No applications/));
  it('mentions other open problems and uses singular wording', () => {
    const a = activeIncident();
    const b = { ...activeIncident(), id: 'second', severityScore: 10, analysis: { impacts: [] } };
    a.analysis.impacts = a.analysis.impacts.slice(0, 2);
    const h = headline(apps, [a, b]);
    expect(h.detail).toBe('1 service that rely on it is already having problems. There is 1 other open problem.');
  });
  it('falls back to IDs for unknown apps', () => {
    const i = { ...activeIncident(), applicationId: 'mystery', analysis: { impacts: [] } };
    expect(headline([], [i]).title).toBe('payments-db in mystery has stopped working.');
    expect(headline([], [i]).detail).toBe('No other services are affected so far.');
  });
});

describe('time helpers', () => {
  it.each([[10, 'just now'], [60, '1 minute ago'], [300, '5 minutes ago'], [3600, '1 hour ago'], [7200, '2 hours ago'], [172800, '2 days ago']])(
    '%is → %s', (s, text) => expect(timeAgo(new Date(NOW - s * 1000).toISOString(), NOW)).toBe(text));
  it('handles bad timestamps', () => expect(timeAgo('nope', NOW)).toBe('at an unknown time'));
  it('formats durations', () => {
    expect(duration('2026-01-01T00:00:00Z', '2026-01-01T00:41:00Z')).toBe('41 min');
    expect(duration('2026-01-01T00:00:00Z', '2026-01-01T02:05:00Z')).toBe('2 h 5 min');
    expect(duration('2026-01-01T02:00:00Z', '2026-01-01T00:00:00Z')).toBe('unknown');
  });
  it('displayName resolves names', () => {
    expect(displayName(apps, 'online-store', 'payments-db')).toEqual({ app: 'Online Store', service: 'Payments database' });
  });
});
