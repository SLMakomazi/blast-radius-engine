// Turns incidents and onboarded applications into plain-language status for the dashboard.
import { analysisOf } from '../incident-visuals.js';

export const STATUS = {
  down: { label: 'Not responding', tone: 'down', rank: 4, meaning: 'A health check failed. People using this part will see errors.' },
  affected: { label: 'Having problems', tone: 'affected', rank: 3, meaning: 'It is running, but errors or slow answers were seen because something it needs is failing.' },
  risk: { label: 'Could be affected', tone: 'risk', rank: 2, meaning: 'It relies on the failing part. No problems have been seen here yet.' },
  unknown: { label: 'Not enough data', tone: 'unknown', rank: 1, meaning: 'The engine cannot tell. Missing data is not the same as healthy.' },
  ok: { label: 'No problems reported', tone: 'ok', rank: 0, meaning: 'Nothing is wrong according to the latest checks.' },
};

const fromImpactState = { ORIGIN: 'down', OBSERVED: 'affected', THEORETICAL_ONLY: 'risk', UNKNOWN: 'unknown', UNEXPECTED: 'affected' };

function impactStatus(impact) {
  if (impact.state === 'ORIGIN') {
    const confirmed = (impact.evidence || []).some(e => e.kind === 'AVAILABILITY_UNAVAILABLE');
    return confirmed || !(impact.evidence || []).length ? 'down' : 'affected';
  }
  return fromImpactState[impact.state] || 'unknown';
}

/** Status of every service of one app, using only that app's ACTIVE incidents. */
export function serviceStatuses(app, incidents = []) {
  const result = Object.fromEntries((app.services || []).map(s => [s.id, 'ok']));
  for (const incident of incidents) {
    if (incident.status !== 'ACTIVE' || incident.applicationId !== app.id) continue;
    if (incident.environment && app.environment && incident.environment !== app.environment) continue;
    for (const impact of analysisOf(incident).impacts || []) {
      const next = impactStatus(impact);
      const current = result[impact.component] || 'ok';
      if (STATUS[next].rank > STATUS[current].rank) result[impact.component] = next;
    }
    if (incident.originComponent && STATUS.down.rank > STATUS[result[incident.originComponent] || 'ok'].rank) result[incident.originComponent] = 'down';
  }
  return result;
}

export function worstStatus(statuses) {
  return Object.values(statuses).reduce((worst, s) => STATUS[s].rank > STATUS[worst].rank ? s : worst, 'ok');
}

/** Share of services with no reported problem, 0–100, or null when nothing is watched. */
export function healthScore(apps, incidents) {
  let total = 0, fine = 0;
  for (const app of apps) {
    const statuses = serviceStatuses(app, incidents);
    for (const s of Object.values(statuses)) { total++; if (s === 'ok') fine++; }
  }
  return total ? Math.round((fine / total) * 100) : null;
}

export function countByStatus(apps, incidents) {
  const counts = { ok: 0, risk: 0, affected: 0, down: 0, unknown: 0 };
  for (const app of apps) for (const s of Object.values(serviceStatuses(app, incidents))) counts[s]++;
  return counts;
}

export function scoreMood(score) {
  if (score === null || score === undefined) return { tone: 'unknown', word: 'No data yet' };
  if (score >= 95) return { tone: 'ok', word: 'Healthy' };
  if (score >= 75) return { tone: 'risk', word: 'Some problems' };
  return { tone: 'down', word: 'Serious problems' };
}

function plural(n, one, many = `${one}s`) { return `${n} ${n === 1 ? one : many}`; }

export function displayName(apps, appId, serviceId) {
  const app = apps.find(a => a.id === appId);
  const service = app?.services?.find(s => s.id === serviceId);
  return { app: app?.name || appId, service: service?.name || serviceId };
}

/** The one sentence at the top of the dashboard. */
export function headline(apps, incidents) {
  const active = incidents.filter(i => i.status === 'ACTIVE');
  if (!apps.length && !active.length) return {
    tone: 'unknown', title: 'No applications are being watched yet.',
    detail: 'Onboard your first application and the engine will start checking it.',
  };
  if (!active.length) return {
    tone: 'ok', title: 'All clear. Nothing is broken right now.',
    detail: `The engine is watching ${plural(apps.length, 'application')} and ${plural(apps.reduce((n, a) => n + (a.services?.length || 0), 0), 'service')}.`,
  };
  const worst = [...active].sort((a, b) => (b.severityScore || 0) - (a.severityScore || 0))[0];
  const names = displayName(apps, worst.applicationId, worst.originComponent);
  const impacts = (analysisOf(worst).impacts || []).filter(i => i.state !== 'ORIGIN');
  const hit = impacts.filter(i => i.state === 'OBSERVED' || i.state === 'UNEXPECTED').length;
  const risk = impacts.filter(i => i.state === 'THEORETICAL_ONLY' || i.state === 'UNKNOWN').length;
  const parts = [];
  if (hit) parts.push(`${plural(hit, 'service')} that rely on it ${hit === 1 ? 'is' : 'are'} already having problems`);
  if (risk) parts.push(`${plural(risk, 'more')} could be affected`);
  return {
    tone: 'down',
    title: `${names.service} in ${names.app} has stopped working.`,
    detail: (parts.length ? parts.join(' and ') + '.' : 'No other services are affected so far.')
      + (active.length > 1 ? ` There ${active.length - 1 === 1 ? 'is' : 'are'} ${plural(active.length - 1, 'other open problem')}.` : ''),
    incidentId: worst.id,
  };
}

export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'at an unknown time';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

export function duration(fromIso, toIso) {
  const ms = Date.parse(toIso) - Date.parse(fromIso);
  if (!Number.isFinite(ms) || ms < 0) return 'unknown';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}
