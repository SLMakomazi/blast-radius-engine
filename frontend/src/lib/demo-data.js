// Sample system used by demo mode and as a visual placeholder. Shapes match the real API.

const minutesAgo = (now, m) => new Date(now - m * 60000).toISOString();

export const DEMO_APPS = [
  {
    id: 'online-store', name: 'Online Store', environment: 'production', team: 'Commerce',
    description: 'The shop customers buy from.', platform: 'aws', region: 'af-south-1', telemetry: { method: 'opentelemetry' },
    services: [
      { id: 'storefront-web', name: 'Storefront website', type: 'website', healthUrl: 'https://shop.example.com/health', dependsOn: ['checkout-api', 'catalog-api'] },
      { id: 'catalog-api', name: 'Product catalogue', type: 'api', healthUrl: 'https://catalog.internal.example.com/health', dependsOn: [] },
      { id: 'checkout-api', name: 'Checkout', type: 'api', healthUrl: 'https://checkout.internal.example.com/health', dependsOn: ['payments-api', 'inventory-api'] },
      { id: 'payments-api', name: 'Payments', type: 'api', healthUrl: 'https://payments.internal.example.com/health', dependsOn: ['payments-db'] },
      { id: 'inventory-api', name: 'Stock levels', type: 'api', healthUrl: 'https://inventory.internal.example.com/health', dependsOn: [] },
      { id: 'payments-db', name: 'Payments database', type: 'database', healthUrl: '', dependsOn: [] },
    ],
  },
  {
    id: 'customer-portal', name: 'Customer Portal', environment: 'production', team: 'Accounts',
    description: 'Where customers manage their accounts.', platform: 'azure', region: 'southafricanorth', telemetry: { method: 'opentelemetry' },
    services: [
      { id: 'portal-web', name: 'Portal website', type: 'website', healthUrl: 'https://portal.example.com/health', dependsOn: ['accounts-api'] },
      { id: 'accounts-api', name: 'Accounts', type: 'api', healthUrl: 'https://accounts.internal.example.com/health', dependsOn: ['accounts-db', 'email-worker'] },
      { id: 'email-worker', name: 'Email sender', type: 'worker', healthUrl: 'https://email.internal.example.com/health', dependsOn: [] },
      { id: 'accounts-db', name: 'Accounts database', type: 'database', healthUrl: '', dependsOn: [] },
    ],
  },
  {
    id: 'warehouse', name: 'Warehouse System', environment: 'production', team: 'Logistics',
    description: 'Tracks stock in the Johannesburg warehouse.', platform: 'on-prem', region: 'JHB data centre', telemetry: { method: 'health-only' },
    services: [
      { id: 'scanner-gateway', name: 'Barcode scanners', type: 'api', healthUrl: 'https://10.0.4.12:8443/health', dependsOn: ['stock-service'] },
      { id: 'stock-service', name: 'Stock service', type: 'api', healthUrl: 'https://10.0.4.20:8443/health', dependsOn: ['stock-db'] },
      { id: 'stock-db', name: 'Stock database', type: 'database', healthUrl: '', dependsOn: [] },
    ],
  },
];

function signal(now, m, component, family, text, kind = 'SYMPTOM') {
  return { timestamp: minutesAgo(now, m), component, family, signal: text, evidenceId: `${family.toLowerCase()}-${component}-${m}`, kind, provider: 'demo' };
}

export function demoIncidents(now = Date.now()) {
  const dbDown = [
    signal(now, 14, 'payments-db', 'HEALTH', 'availability health DOWN', 'AVAILABILITY_UNAVAILABLE'),
    signal(now, 9, 'payments-db', 'HEALTH', 'availability health DOWN', 'AVAILABILITY_UNAVAILABLE'),
    signal(now, 2, 'payments-db', 'HEALTH', 'availability health DOWN', 'AVAILABILITY_UNAVAILABLE'),
  ];
  const payments = [
    signal(now, 13, 'payments-api', 'LOG', 'ERROR log: database connectivity lost'),
    signal(now, 12, 'payments-api', 'TRACE', 'error span: POST /charge'),
    signal(now, 8, 'payments-api', 'METRIC', 'http.server.requests.seconds.count 5xx counter increased by 212'),
    signal(now, 5, 'payments-api', 'HEALTH', 'readiness health DOWN'),
  ];
  const checkout = [
    signal(now, 12, 'checkout-api', 'TRACE', 'slow span: POST /orders duration=4120ms'),
    signal(now, 6, 'checkout-api', 'METRIC', 'HTTP mean latency 3.870s across 418 requests'),
  ];
  const active = {
    id: '7c1e2a90-4b7d-4a52-9d55-1f0a6e3c2b11', applicationId: 'online-store', environment: 'production', status: 'ACTIVE',
    startedAt: minutesAgo(now, 14), resolvedAt: null, originComponent: 'payments-db', originConfidence: 'HIGH',
    severityLevel: 'HIGH', severityScore: 82, analysisFrom: minutesAgo(now, 15), analysisTo: minutesAgo(now, 0),
    createdAt: minutesAgo(now, 14), updatedAt: minutesAgo(now, 0), incidentType: 'OUTAGE', availabilityStatus: 'UNAVAILABLE',
    analysis: {
      incidentType: 'OUTAGE', availabilityStatus: 'UNAVAILABLE', to: minutesAgo(now, 0),
      origin: { component: 'payments-db', confidence: 'HIGH' },
      coverage: { logs: 'AVAILABLE', metrics: 'AVAILABLE', traces: 'AVAILABLE', health: 'AVAILABLE', fullyCovered: true },
      impacts: [
        { component: 'payments-db', state: 'ORIGIN', distance: 0, path: ['payments-db'], evidence: dbDown },
        { component: 'payments-api', state: 'OBSERVED', distance: 1, path: ['payments-db', 'payments-api'], evidence: payments },
        { component: 'checkout-api', state: 'OBSERVED', distance: 2, path: ['payments-db', 'payments-api', 'checkout-api'], evidence: checkout },
        { component: 'storefront-web', state: 'THEORETICAL_ONLY', distance: 3, path: ['payments-db', 'payments-api', 'checkout-api', 'storefront-web'], evidence: [] },
      ],
      timeline: [...dbDown, ...payments, ...checkout].sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
      severity: { level: 'HIGH', score: 82 },
    },
  };
  const resolvedEvidence = [
    signal(now, 26 * 60, 'accounts-db', 'HEALTH', 'availability health DOWN', 'AVAILABILITY_UNAVAILABLE'),
    signal(now, 26 * 60 - 1, 'accounts-api', 'LOG', 'ERROR log: connection timeout'),
    signal(now, 26 * 60 - 40, 'accounts-db', 'HEALTH', 'availability check UP', 'AVAILABILITY_AVAILABLE'),
  ];
  const resolved = {
    id: '2b9f4d61-0e3a-4c8e-8a1f-6d2c7b5e9a40', applicationId: 'customer-portal', environment: 'production', status: 'RESOLVED',
    startedAt: minutesAgo(now, 26 * 60), resolvedAt: minutesAgo(now, 26 * 60 - 41), originComponent: 'accounts-db', originConfidence: 'HIGH',
    severityLevel: 'MEDIUM', severityScore: 54, analysisFrom: minutesAgo(now, 26 * 60 + 1), analysisTo: minutesAgo(now, 26 * 60 - 41),
    createdAt: minutesAgo(now, 26 * 60), updatedAt: minutesAgo(now, 26 * 60 - 41), incidentType: 'OUTAGE', availabilityStatus: 'RECOVERED',
    analysis: {
      incidentType: 'OUTAGE', availabilityStatus: 'RECOVERED', to: minutesAgo(now, 26 * 60 - 41),
      origin: { component: 'accounts-db', confidence: 'HIGH' },
      coverage: { logs: 'AVAILABLE', metrics: 'PARTIAL', traces: 'AVAILABLE', health: 'AVAILABLE', fullyCovered: false },
      impacts: [
        { component: 'accounts-db', state: 'ORIGIN', distance: 0, path: ['accounts-db'], evidence: resolvedEvidence.slice(0, 1) },
        { component: 'accounts-api', state: 'OBSERVED', distance: 1, path: ['accounts-db', 'accounts-api'], evidence: resolvedEvidence.slice(1, 2) },
        { component: 'portal-web', state: 'UNKNOWN', distance: 2, path: ['accounts-db', 'accounts-api', 'portal-web'], evidence: [] },
      ],
      timeline: resolvedEvidence,
      severity: { level: 'MEDIUM', score: 54 },
    },
  };
  return [active, resolved];
}

export const DEMO_DIAGNOSIS = {
  diagnosisId: 'demo-diagnosis', provider: 'sample', model: 'demo', evidenceVersion: 1,
  summary: 'The payments database stopped answering health checks. Payments and Checkout started failing right after, so customers cannot pay.',
  probableCause: 'The database is unavailable. The evidence does not show why: it may have stopped, run out of resources, or become unreachable on the network.',
  immediateActions: ['Check whether the payments database is running and reachable.', 'Tell the store team that checkout is failing.'],
  mediumTermActions: ['Add a standby database that takes over automatically.'],
  strategicActions: ['Let Checkout queue orders when Payments is down instead of failing.'],
  limitations: ['This is sample data shown in demo mode.'],
};
