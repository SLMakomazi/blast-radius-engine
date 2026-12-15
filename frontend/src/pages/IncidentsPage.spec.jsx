import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IncidentsPage, getImpactScope, Diagnosis } from './IncidentsPage.jsx';
import { apps, activeIncident, resolvedIncident, fakeApi, NOW } from '../test/fixtures.js';

const renderPage = (props = {}) => render(<IncidentsPage api={fakeApi()} apps={apps} now={NOW} pollMs={60000} {...props} />);

describe('IncidentsPage', () => {
  it('lists open problems with human names and severity in words', async () => {
    renderPage();
    const item = await screen.findByRole('button', { name: /Payments database/ });
    expect(item).toHaveTextContent('Serious');
    expect(item).toHaveTextContent('Online Store · production');
    expect(item).toHaveTextContent('14 minutes ago');
    expect(screen.getByText('Pick a problem on the left to see what happened.')).toBeInTheDocument();
  });

  it('navigates to the problem when it is picked', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Payments database/ }));
    expect(window.location.hash).toBe(`#/incidents/${activeIncident().id}`);
  });

  it('shows the full story of the selected problem', async () => {
    renderPage({ selectedId: activeIncident().id });
    expect(await screen.findByRole('heading', { name: 'Payments database has stopped working' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /How bad is it\?: 82 out of 100/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Services in the blast radius\. Where it started: 1, Having problems: 2, Could be affected: 1, Not enough data: 0/ })).toBeInTheDocument();
    expect(screen.getByText('3 steps')).toBeInTheDocument();
    expect(screen.getByText('Part of the chain')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What happened. What could happen next.' })).toBeInTheDocument();
    expect(screen.getByText('9 observations')).toBeInTheDocument();
  });

  it('filters the evidence by kind, search and service', async () => {
    const user = userEvent.setup();
    renderPage({ selectedId: activeIncident().id });
    await screen.findByText('9 observations');
    const explorer = document.getElementById('evidence-explorer');
    const total = () => explorer.querySelector('.evidence-total').textContent;
    await user.click(within(explorer).getByRole('button', { name: 'Health checks' }));
    expect(total()).toBe('4 observations');
    await user.click(within(explorer).getByRole('button', { name: 'All' }));
    await user.type(screen.getByLabelText('Search evidence'), 'checkout');
    expect(total()).toBe('2 observations');
    await user.type(screen.getByLabelText('Search evidence'), 'zzz');
    expect(screen.getByText('No evidence matches these filters.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Search evidence'));
    await user.click(within(explorer).getByRole('button', { name: 'Error records' }));
    expect(total()).toBe('1 observation');
  });

  it('jumps to a service’s evidence from the map', async () => {
    const user = userEvent.setup();
    renderPage({ selectedId: activeIncident().id });
    await user.click(await screen.findByRole('button', { name: /payments-api/ }));
    await user.click(screen.getByRole('button', { name: /Inspect supporting evidence/ }));
    expect(screen.getByRole('heading', { name: 'Evidence: payments-api' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'All services' }));
    expect(screen.getByRole('heading', { name: 'Evidence: all services' })).toBeInTheDocument();
  });

  it('switches to fixed problems and searches them', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: /Payments database/ });
    await user.click(screen.getByRole('tab', { name: 'Fixed' }));
    expect(await screen.findByRole('button', { name: /Accounts database/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Fixed' })).toHaveAttribute('aria-selected', 'true');
    await user.type(screen.getByLabelText('Search incidents'), 'nothing-like-this');
    expect(screen.getByText('No problems match your search.')).toBeInTheDocument();
  });

  it('describes a fixed problem in the past tense with how long it lasted', async () => {
    renderPage({ selectedId: resolvedIncident().id });
    expect(await screen.findByRole('heading', { name: 'Accounts database was down and is fixed' })).toBeInTheDocument();
    expect(screen.getByText(/fixed after 41 min/)).toBeInTheDocument();
    expect(screen.getByText('Partly working')).toBeInTheDocument();
  });

  it('shows friendly empty states', async () => {
    renderPage({ api: fakeApi({ listIncidents: async () => [] }) });
    expect(await screen.findByText('Nothing is broken right now.')).toBeInTheDocument();
  });

  it('writes an AI explanation on request', async () => {
    const user = userEvent.setup();
    renderPage({ selectedId: activeIncident().id });
    await user.click(await screen.findByRole('button', { name: /Explain this problem/ }));
    expect(await screen.findByText('Database stopped.')).toBeInTheDocument();
    expect(screen.getByText('Restart it')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Write again/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Select saved diagnosis')).toBeInTheDocument();
  });

  it('loads saved explanations', async () => {
    const saved = [{ diagnosisId: 's1', evidenceVersion: 2, evidenceCapturedAt: '2026-12-15T09:50:00Z', provider: 'p', model: 'm', summary: 'Saved summary', probableCause: 'c' }];
    renderPage({ selectedId: activeIncident().id, api: fakeApi({ listDiagnoses: async () => saved }) });
    expect(await screen.findByText('Saved summary')).toBeInTheDocument();
  });

  it('shows errors from the engine', async () => {
    renderPage({ api: fakeApi({ listIncidents: async () => { throw new Error('The engine answered with HTTP 503'); } }) });
    expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 503');
  });

  it('reports a failed explanation', async () => {
    const user = userEvent.setup();
    renderPage({ selectedId: activeIncident().id, api: fakeApi({ runDiagnosis: async () => { throw new Error('AI is off'); } }) });
    await user.click(await screen.findByRole('button', { name: /Explain this problem/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI is off');
  });

  it('refreshes in the background without losing the selection', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi();
    const spy = vi.spyOn(api, 'getIncident');
    render(<IncidentsPage api={api} apps={apps} now={NOW} pollMs={1000} selectedId={activeIncident().id} />);
    await screen.findByRole('heading', { name: 'Payments database has stopped working' });
    const before = spy.mock.calls.length;
    await act(async () => { vi.advanceTimersByTime(1100); });
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(before));
    expect(screen.getByRole('heading', { name: 'Payments database has stopped working' })).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe('helpers', () => {
  it.each([[[1, 2], 2, 'Whole chain'], [[1, 2], 1, 'Part of the chain'], [[1], 0, 'None'], [[], 0, 'None']])('getImpactScope', (impacts, n, out) => expect(getImpactScope(impacts, n)).toBe(out));
  it('Diagnosis renders action groups and limitations', () => {
    render(<Diagnosis data={{ provider: 'p', model: 'm', evidenceVersion: 1, summary: 's', probableCause: 'c', immediateActions: ['a1'], mediumTermActions: null, strategicActions: ['s1'], limitations: ['l1'] }} />);
    expect(screen.getByText('Evidence version 1')).toBeInTheDocument();
    expect(screen.getByText('a1')).toBeInTheDocument();
    expect(screen.getByText('l1')).toBeInTheDocument();
  });
});
