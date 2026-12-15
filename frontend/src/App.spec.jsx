import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App.jsx';
import { fakeApi, NOW } from './test/fixtures.js';
import { createApi } from './lib/api.js';

const go = async hash => act(async () => { window.location.hash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); });
const renderApp = (api = fakeApi()) => render(<App api={api} pollMs={60000} clock={() => NOW} />);

describe('App shell', () => {
  it('starts on the overview with live data and an open-problem count in the menu', async () => {
    renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: /Payments database in Online Store/ })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByLabelText('1 open')).toBeInTheDocument();
    expect(screen.getByText('Watching live')).toBeInTheDocument();
  });

  it('moves between every page from the menu', async () => {
    renderApp();
    await screen.findByRole('heading', { level: 1, name: /Payments database/ });
    for (const [hash, heading] of [['#/applications', 'Applications'], ['#/onboard', 'Onboard an application'], ['#/incidents', 'Problems'], ['#/help', 'How to read this dashboard'], ['#/applications/warehouse', 'Warehouse System']]) {
      await go(hash);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    }
    await go('#/nowhere');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('asks the engine once per poll when it runs with the real clock, as it does in production', async () => {
    const listApplications = vi.fn(() => new Promise(resolve => setTimeout(() => resolve({ items: [], source: 'server' }), 2)));
    render(<App api={fakeApi({ listApplications })} pollMs={60000} />);
    await act(() => new Promise(resolve => setTimeout(resolve, 150)));
    expect(listApplications).toHaveBeenCalledTimes(1);
  });

  it('keeps the last data and says so when the engine stops answering', async () => {
    renderApp(fakeApi({ listIncidents: async () => { throw new Error('The engine answered with HTTP 502'); } }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Live updates stopped: The engine answered with HTTP 502');
    expect(screen.getByText('Updates paused')).toBeInTheDocument();
  });

  it('onboards an app end to end and shows it in the list', async () => {
    const user = userEvent.setup();
    const api = createApi({ fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
    renderApp(api);
    await go('#/onboard');
    await user.type(await screen.findByLabelText('Application name'), 'Billing');
    await user.click(screen.getByRole('radio', { name: /Google Cloud/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText('Service name'), 'Invoices');
    await user.type(screen.getByLabelText(/Health check address/), 'https://invoices.example.com/health');
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Onboard application' }));
    expect(await screen.findByRole('heading', { name: 'Billing is onboarded' })).toBeInTheDocument();
    await go('#/applications');
    expect(await screen.findByText(/kept in this browser only/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Billing/ })).toHaveAttribute('href', '#/applications/billing');
  });

  it('removes an app and returns to the list', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    let list = [{ id: 'temp', name: 'Temp', environment: 'production', platform: 'aws', source: 'server', services: [{ id: 's', name: 'S', type: 'api', healthUrl: 'https://s.io', dependsOn: [] }] }];
    api.listApplications = async () => ({ items: list, source: 'server' });
    api.removeApplication = vi.fn(async () => { list = []; });
    renderApp(api);
    await go('#/applications/temp');
    await user.click(await screen.findByRole('button', { name: /Stop watching this application/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, stop watching' }));
    await waitFor(() => expect(window.location.hash).toBe('#/applications'));
    expect(api.removeApplication).toHaveBeenCalledWith('temp');
  });

  it('reports a failed removal', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.listApplications = async () => ({ items: [{ id: 'temp', name: 'Temp', environment: 'production', platform: 'aws', source: 'server', services: [] }], source: 'server' });
    api.removeApplication = async () => { throw new Error('HTTP 500'); };
    renderApp(api);
    await go('#/applications/temp');
    await user.click(await screen.findByRole('button', { name: /Stop watching this application/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, stop watching' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The application was not removed: HTTP 500');
  });

  it('opens a problem from the overview', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: 'See what happened' }));
    expect(window.location.hash).toMatch(/^#\/incidents\//);
  });

  it('offers a skip link for keyboard users', () => {
    renderApp();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
  });
});
