import { describe, it, expect } from 'vitest';
import { analysisOf, explainSignal, nodeView, graphFor, matchesIncident, evidenceBuckets, incidentClassification, evidenceFor } from './incident-visuals.js';
import { activeIncident, resolvedIncident } from './test/fixtures.js';

describe('incident visuals', () => {
  it('parses string snapshots and tolerates bad JSON', () => {
    expect(analysisOf({ analysisSnapshot: '{"a":1}' })).toEqual({ a: 1 });
    expect(analysisOf({ analysisSnapshot: '{bad' })).toEqual({});
    expect(analysisOf(null)).toEqual({});
  });
  it.each([
    ['liveness unreachable', /unavailable or unreachable/], ['readiness health DOWN', /not ready/],
    ['ERROR log: database connectivity lost', /database connection/], ['sustained database connection-pool contention', /free database connections/],
    ['sustained process CPU usage >= 90%', /Processor/], ['slow span: x duration=4000ms', /too long/],
    ['dependency error observed by a', /caller reported/], ['error span: POST /x', /returning errors/], ['FATAL log: x', /Error events/], ['something', /recorded observation/],
  ])('explains %s', (signal, re) => expect(explainSignal(signal)).toMatch(re));
  it('builds coloured nodes and dependency edges for the map', () => {
    const { nodes, edges } = graphFor(activeIncident());
    expect(nodes.map(n => [n.component, n.tone])).toEqual([['payments-db', 'failed'], ['payments-api', 'degraded'], ['checkout-api', 'degraded'], ['storefront-web', 'risk']]);
    expect(edges).toHaveLength(3);
    expect(nodes[0].label).toBe('Failure origin');
  });
  it('shows resolved incidents as recovered history', () => {
    expect(graphFor(resolvedIncident()).nodes.every(n => n.tone === 'recovered')).toBe(true);
  });
  it('gives unknown services an honest explanation', () => {
    const n = nodeView({ component: 'x', state: 'UNKNOWN', path: [] }, activeIncident());
    expect(n.tone).toBe('unknown');
    expect(n.reason).toMatch(/not proof that it is healthy/);
  });
  it('searches across origin, impacts and signals', () => {
    expect(matchesIncident(activeIncident(), 'checkout')).toBe(true);
    expect(matchesIncident(activeIncident(), 'connectivity')).toBe(true);
    expect(matchesIncident(activeIncident(), 'zebra')).toBe(false);
  });
  it('buckets evidence by time and family', () => {
    const b = evidenceBuckets(analysisOf(activeIncident()), 4);
    expect(b).toHaveLength(4);
    expect(b.reduce((n, x) => n + x.total, 0)).toBe(9);
    expect(evidenceBuckets({})).toEqual([]);
  });
  it('classifies and dedupes', () => {
    expect(incidentClassification(activeIncident())).toBe('OUTAGE · UNAVAILABLE');
    expect(incidentClassification(resolvedIncident())).toBe('OUTAGE · RECOVERED');
    const a = analysisOf(activeIncident());
    expect(evidenceFor(a.impacts[0], a)).toHaveLength(3);
  });
});
