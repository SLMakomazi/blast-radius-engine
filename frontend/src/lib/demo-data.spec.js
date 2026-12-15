import { describe, it, expect } from 'vitest';
import { DEMO_APPS, demoIncidents, DEMO_DIAGNOSIS } from './demo-data.js';
import { validateAll, findCycle } from './onboarding.js';

describe('demo data', () => {
  it('every sample app would pass onboarding validation and has no loops', () => {
    for (const app of DEMO_APPS) {
      const draft = { ...app, idEdited: true, team: app.team, description: app.description };
      expect(validateAll(draft)).toEqual({});
      expect(findCycle(app.services)).toBeNull();
    }
  });
  it('incidents reference real sample services and have API-shaped fields', () => {
    for (const i of demoIncidents(Date.parse('2026-12-15T10:00:00Z'))) {
      const app = DEMO_APPS.find(a => a.id === i.applicationId);
      const ids = app.services.map(s => s.id);
      expect(ids).toContain(i.originComponent);
      i.analysis.impacts.forEach(imp => { expect(ids).toContain(imp.component); expect(imp.path[0]).toBe(i.originComponent); });
      for (const key of ['id', 'status', 'startedAt', 'severityLevel', 'severityScore', 'originConfidence', 'analysis']) expect(i).toHaveProperty(key);
      expect(i.analysis.timeline).toEqual([...i.analysis.timeline].sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
    }
  });
  it('the sample diagnosis says it is sample data', () => expect(DEMO_DIAGNOSIS.limitations.join(' ')).toMatch(/sample/));
});
