import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ServiceMap, EvidenceCharts, SignalExplanation } from './ServiceMap.jsx';
import { activeIncident, resolvedIncident } from './test/fixtures.js';

describe('ServiceMap', () => {
  it('draws every service with its status and explains the origin first', () => {
    render(<ServiceMap incident={activeIncident()} onEvidence={vi.fn()} />);
    expect(screen.getByText('4 services · 3 recorded connections')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'payments-db' })).toBeInTheDocument();
    expect(screen.getByText(/storefront-web: possible or uncertain impact/)).toBeInTheDocument();
  });
  it('highlights search matches and explains a picked service', async () => {
    const user = userEvent.setup();
    const onEvidence = vi.fn();
    render(<ServiceMap incident={activeIncident()} onEvidence={onEvidence} />);
    await user.type(screen.getByLabelText('Search service map'), 'checkout');
    expect(screen.getByText('1 of 4 services match')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear map search' }));
    await user.click(screen.getByRole('button', { name: /checkout-api/ }));
    expect(screen.getByRole('heading', { level: 3, name: 'checkout-api' })).toBeInTheDocument();
    expect(screen.getByText('Recorded impact path: payments-db → payments-api → checkout-api')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Inspect supporting evidence/ }));
    expect(onEvidence).toHaveBeenCalledWith('checkout-api');
  });
  it('says when a search finds nothing', async () => {
    const user = userEvent.setup();
    render(<ServiceMap incident={activeIncident()} onEvidence={vi.fn()} />);
    await user.type(screen.getByLabelText('Search service map'), 'zzz');
    expect(screen.getByText(/No matching services/)).toBeInTheDocument();
  });
  it('copies a team summary, or explains when copying is blocked', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<ServiceMap incident={activeIncident()} onEvidence={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Copy summary for your team' }));
    expect(write.mock.calls[0][0]).toMatch(/Likely origin: payments-db \(HIGH confidence\)/);
    expect(await screen.findByText(/Summary copied/)).toBeInTheDocument();
    write.mockRejectedValue(new Error('no'));
    await user.click(screen.getByRole('button', { name: 'Copy summary for your team' }));
    expect(await screen.findByText(/Copy unavailable/)).toBeInTheDocument();
  });
  it('marks resolved incidents as history', () => {
    render(<ServiceMap incident={resolvedIncident()} onEvidence={vi.fn()} />);
    expect(screen.getByText('Historical · resolved')).toBeInTheDocument();
    expect(screen.getByText(/This incident was resolved/)).toBeInTheDocument();
  });
  it('handles an incident with no map', () => {
    render(<ServiceMap incident={{ ...activeIncident(), analysis: {} }} onEvidence={vi.fn()} />);
    expect(screen.getByText('No service map was included in this incident.')).toBeInTheDocument();
  });
});

describe('EvidenceCharts', () => {
  it('summarises impact and lets you filter by evidence kind', async () => {
    const user = userEvent.setup();
    const onFamily = vi.fn();
    render(<EvidenceCharts incident={activeIncident()} onFamily={onFamily} />);
    expect(screen.getByRole('img', { name: /Unavailable: 1, Failure signals: 2, At risk: 1/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Health checks' }));
    expect(onFamily).toHaveBeenCalledWith('HEALTH');
  });
  it('copes with no timestamped evidence', () => {
    render(<EvidenceCharts incident={{ ...activeIncident(), analysis: { impacts: [] } }} onFamily={vi.fn()} />);
    expect(screen.getByText('No timestamped evidence in this snapshot.')).toBeInTheDocument();
  });
});

describe('SignalExplanation', () => {
  it('pairs the plain explanation with the technical text', () => {
    render(<SignalExplanation signal="liveness unreachable" />);
    expect(screen.getByText(/unavailable or unreachable/)).toBeInTheDocument();
    expect(screen.getByText('liveness unreachable')).toBeInTheDocument();
  });
});
