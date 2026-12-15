import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OverviewPage, AppTile } from './OverviewPage.jsx';
import { apps, incidents, activeIncident, NOW } from '../test/fixtures.js';
import { serviceStatuses } from '../lib/health.js';

describe('OverviewPage during an outage', () => {
  it('leads with one plain sentence and a way into the problem', async () => {
    const user = userEvent.setup();
    const onOpenIncident = vi.fn();
    render(<OverviewPage apps={apps} incidents={incidents().filter(i => i.status === 'ACTIVE')} now={NOW} onOpenIncident={onOpenIncident} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Payments database in Online Store has stopped working.' })).toBeInTheDocument();
    expect(screen.getByText('Something needs attention')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'See what happened' })[0]);
    expect(onOpenIncident).toHaveBeenCalledWith(activeIncident().id);
  });

  it('shows the health gauge, service breakdown and open problem count', () => {
    render(<OverviewPage apps={apps} incidents={[activeIncident()]} now={NOW} onOpenIncident={vi.fn()} />);
    expect(screen.getByRole('img', { name: /System health: Serious problems: 69 out of 100/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Services by status\. No problems: 9, Could be affected: 1, Having problems: 2, Not responding: 1/ })).toBeInTheDocument();
    expect(screen.getByText('Oldest started 14 minutes ago')).toBeInTheDocument();
  });

  it('never shows invented measurements', () => {
    render(<OverviewPage apps={apps} incidents={[activeIncident()]} now={NOW} onOpenIncident={vi.fn()} />);
    expect(screen.queryByText(/requests|\/ min|\d ms|sample/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /trend|over 30 minutes/i })).not.toBeInTheDocument();
  });

  it('lists applications worst first and the open problems', async () => {
    const user = userEvent.setup();
    const onOpenIncident = vi.fn();
    render(<OverviewPage apps={[...apps].reverse()} incidents={[activeIncident()]} now={NOW} onOpenIncident={onOpenIncident} />);
    const tiles = screen.getAllByRole('link').filter(a => a.className.includes('app-tile'));
    expect(tiles[0]).toHaveTextContent('Online Store');
    expect(tiles[0]).toHaveTextContent('4 of 6 services need attention');
    const list = screen.getByRole('heading', { name: 'Open problems', level: 2, hidden: false }).closest('section');
    await user.click(within(list).getByRole('button'));
    expect(onOpenIncident).toHaveBeenCalled();
  });
});

describe('OverviewPage when calm or empty', () => {
  it('says all clear and offers the application list', () => {
    render(<OverviewPage apps={apps} incidents={[]} now={NOW} onOpenIncident={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'All clear. Nothing is broken right now.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View applications' })).toHaveAttribute('href', '#/applications');
    expect(screen.getByText('Nothing is broken right now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See what happened' })).not.toBeInTheDocument();
  });
  it('does not claim all clear before the first health check', () => {
    render(<OverviewPage apps={apps.map(a => ({ ...a, checks: [] }))} incidents={[]} now={NOW} onOpenIncident={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'No health results yet.' })).toBeInTheDocument();
    expect(screen.queryByText(/all clear|services fine/i)).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: /System health: No data yet/ })).toBeInTheDocument();
  });
  it('invites the first onboarding when nothing is watched', () => {
    render(<OverviewPage apps={[]} incidents={[]} now={NOW} onOpenIncident={vi.fn()} />);
    expect(screen.getByText('No applications yet. Onboard one to start watching it.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Onboard an application' })[0]).toHaveAttribute('href', '#/onboard');
    expect(screen.getByRole('img', { name: /System health: No data yet: 0 out of 100\. Onboard an application/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Blast map. No services are being watched yet.' })).toBeInTheDocument();
  });
});

describe('AppTile', () => {
  it('links to the app and summarises its health', () => {
    const portal = apps.find(a => a.id === 'customer-portal');
    render(<AppTile app={portal} statuses={serviceStatuses(portal, [])} />);
    const tile = screen.getByRole('link');
    expect(tile).toHaveAttribute('href', '#/applications/customer-portal');
    expect(tile).toHaveTextContent('Azure · production');
    expect(tile).toHaveTextContent('All 4 services fine');
  });
  it('handles unknown platforms', () => {
    render(<AppTile app={{ ...apps[0], platform: 'mars' }} statuses={{}} />);
    expect(screen.getByRole('link')).toHaveTextContent('Other · production');
  });
});
