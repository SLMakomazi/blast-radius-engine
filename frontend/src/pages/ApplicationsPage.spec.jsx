import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplicationsPage } from './ApplicationsPage.jsx';
import { apps, activeIncident, NOW } from '../test/fixtures.js';

describe('ApplicationsPage list', () => {
  it('shows every app and filters by search', async () => {
    const user = userEvent.setup();
    render(<ApplicationsPage apps={apps} incidents={[]} now={NOW} source="server" />);
    expect(screen.getByText('3 onboarded. Select one to see its services.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search applications'), 'email');
    expect(screen.getAllByRole('link').filter(l => l.className.includes('app-tile')).map(l => l.textContent)).toEqual([expect.stringContaining('Customer Portal')]);
    await user.clear(screen.getByLabelText('Search applications'));
    await user.type(screen.getByLabelText('Search applications'), 'zzz');
    expect(screen.getByText('No application matches “zzz”.')).toBeInTheDocument();
  });
  it('warns when apps are only kept in this browser', () => {
    render(<ApplicationsPage apps={apps} incidents={[]} source="browser" />);
    expect(screen.getByText(/kept in this browser only/)).toBeInTheDocument();
  });
  it('has an empty state that leads to onboarding', () => {
    render(<ApplicationsPage apps={[]} incidents={[]} />);
    expect(screen.getByRole('link', { name: 'Onboard your first application' })).toHaveAttribute('href', '#/onboard');
  });
});

describe('ApplicationsPage detail', () => {
  it('shows each service with its live status and what it needs', () => {
    render(<ApplicationsPage apps={apps} incidents={[activeIncident()]} selectedId="online-store" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Online Store' })).toBeInTheDocument();
    expect(screen.getByText('Amazon Web Services, af-south-1 · production · Owned by Commerce')).toBeInTheDocument();
    const row = screen.getByRole('rowheader', { name: /Payments database/ }).closest('tr');
    expect(within(row).getByText('Not responding')).toBeInTheDocument();
    const checkout = screen.getByRole('rowheader', { name: /^Checkout/ }).closest('tr');
    expect(within(checkout).getByText('Payments, Stock levels')).toBeInTheDocument();
    expect(screen.getByText(/# Onboarding file for Online Store/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Dependency preview: Storefront website needs Checkout/ })).toBeInTheDocument();
  });
  it('says why a service could not be checked, and which are not checked at all', () => {
    const app = { ...apps[2], checks: [{ serviceId: 'scanner-gateway', state: 'UNKNOWN', checkedAt: '2026-12-15T10:00:00Z', message: 'The address asks for a login, so the engine cannot check it.' }] };
    render(<ApplicationsPage apps={[app]} incidents={[]} selectedId="warehouse" />);
    const row = screen.getByRole('rowheader', { name: /Barcode scanners/ }).closest('tr');
    expect(within(row).getByText('Not enough data')).toBeInTheDocument();
    expect(within(row).getByText(/asks for a login/)).toBeInTheDocument();
    expect(within(screen.getByRole('rowheader', { name: /Stock database/ }).closest('tr')).getByText('Not checked')).toBeInTheDocument();
  });
  it('asks before removing an app', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    const list = [{ ...apps[2], source: 'browser', team: '', region: '', description: '' }];
    render(<ApplicationsPage apps={list} incidents={[]} selectedId="warehouse" onRemove={onRemove} />);
    expect(screen.getByText('No description')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Stop watching this application/ }));
    await user.click(screen.getByRole('button', { name: 'Keep watching' }));
    expect(onRemove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Stop watching this application/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, stop watching' }));
    expect(onRemove).toHaveBeenCalledWith('warehouse');
  });
  it('explains a missing app', () => {
    render(<ApplicationsPage apps={apps} incidents={[]} selectedId="gone" />);
    expect(screen.getByText(/No application has the ID “gone”/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /All applications/ })).toHaveAttribute('href', '#/applications');
  });
});
