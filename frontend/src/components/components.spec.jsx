import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Gauge, arcPath } from './charts/Gauge.jsx';
import { Donut, donutArcs } from './charts/Donut.jsx';
import { AreaChart, Sparkline, scalePoints, linePath } from './charts/AreaChart.jsx';
import { StatusBadge, Explain } from './StatusBadge.jsx';
import { RippleMap, rippleLayout, rippleModel } from './RippleMap.jsx';
import { apps, incidents } from '../test/fixtures.js';

const series = [{ t: 0, v: 1 }, { t: 60000, v: 5 }, { t: 120000, v: 3 }];

describe('Gauge', () => {
  it('describes its value for screen readers and clamps it', () => {
    render(<Gauge value={130} label="System health" caption="All fine" />);
    expect(screen.getByRole('img', { name: 'System health: 100 out of 100. All fine' })).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
  });
  it('draws arcs', () => {
    expect(arcPath(120, 124, 96, 0, 180)).toBe('M 24.00 124.00 A 96 96 0 0 1 216.00 124.00');
    const { container } = render(<Gauge value={-5} label="x" tone="down" />);
    expect(container.querySelector('figure')).toHaveClass('tone-down');
    expect(screen.getByText('0')).toBeInTheDocument();
  });
});

describe('Donut', () => {
  const segments = [{ key: 'a', label: 'Fine', value: 3, tone: 'ok' }, { key: 'b', label: 'Broken', value: 1, tone: 'down' }, { key: 'c', label: 'None', value: 0, tone: 'risk' }];
  it('splits the circle by share and skips empty segments', () => {
    const arcs = donutArcs(segments);
    expect(arcs.map(a => a.key)).toEqual(['a', 'b']);
    expect(arcs[0].share).toBe(0.75);
    expect(donutArcs([{ key: 'x', value: 0 }])).toEqual([]);
  });
  it('renders a legend and an accessible summary', () => {
    render(<Donut title="Services" segments={segments} centerValue={4} centerLabel="services" />);
    expect(screen.getByRole('img', { name: 'Services. Fine: 3, Broken: 1, None: 0' })).toBeInTheDocument();
    expect(screen.getByRole('list')).toHaveTextContent('Broken1');
  });
  it('draws a full ring for a single segment', () => {
    const { container } = render(<Donut title="t" segments={[{ key: 'a', label: 'All', value: 2, tone: 'ok' }]} />);
    expect(container.querySelectorAll('circle.donut-seg')).toHaveLength(1);
  });
});

describe('AreaChart and Sparkline', () => {
  it('scales points into the box', () => {
    const pts = scalePoints(series, 100, 50, 0);
    expect(pts[0]).toMatchObject({ x: 0, y: 40 });
    expect(pts[1]).toMatchObject({ x: 50, y: 0 });
    expect(linePath(pts)).toBe('M 0.0 40.0 L 50.0 0.0 L 100.0 20.0');
    expect(scalePoints([], 1, 1)).toEqual([]);
  });
  it('shows the nearest value when pointed at', () => {
    render(<AreaChart series={series} label="Traffic" format={v => `${v} req`} width={100} />);
    const svg = screen.getByRole('img', { name: 'Traffic' });
    expect(screen.getByText('Point at the chart to see a value')).toBeInTheDocument();
    svg.getBoundingClientRect = () => ({ left: 0, width: 100 });
    fireEvent.pointerMove(svg, { clientX: 52 });
    expect(screen.getByText('5 req')).toBeInTheDocument();
    fireEvent.pointerLeave(svg);
    expect(screen.queryByText('5 req')).not.toBeInTheDocument();
  });
  it('draws a threshold line and handles empty data', () => {
    const { container } = render(<AreaChart series={series} threshold={4} label="x" />);
    expect(container.querySelector('.threshold')).toBeInTheDocument();
    render(<AreaChart series={[]} label="y" />);
    expect(screen.getByText('No data yet')).toBeInTheDocument();
  });
  it('sparkline renders a labelled line or nothing', () => {
    render(<Sparkline series={series} label="Trend" />);
    expect(screen.getByRole('img', { name: 'Trend' })).toBeInTheDocument();
    const { container } = render(<Sparkline series={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('StatusBadge and Explain', () => {
  it('shows a label and explains it on hover', () => {
    render(<StatusBadge status="down" />);
    const badge = screen.getByText('Not responding');
    expect(badge).toHaveAttribute('title', expect.stringMatching(/health check failed/));
    expect(badge).toHaveClass('tone-down');
  });
  it('falls back to unknown and accepts a custom label', () => {
    render(<StatusBadge status="weird" label="Custom" />);
    expect(screen.getByText('Custom')).toHaveClass('tone-unknown');
  });
  it('Explain opens to reveal its content', () => {
    render(<Explain title="Why?"><p>Because.</p></Explain>);
    fireEvent.click(screen.getByText('Why?'));
    expect(screen.getByText('Because.')).toBeVisible();
  });
});

describe('RippleMap', () => {
  it('puts the failing service in the centre and the rest on rings by distance', () => {
    const m = rippleModel(apps, incidents());
    expect(m.mode).toBe('incident');
    expect(m.nodes.map(n => [n.name, n.status, n.ring])).toEqual([
      ['Payments database', 'down', 0], ['Payments', 'affected', 1], ['Checkout', 'affected', 2], ['Storefront website', 'risk', 3],
    ]);
  });
  it('shows one node per application, not its services, when nothing is broken', () => {
    const m = rippleModel(apps, []);
    expect(m.mode).toBe('calm');
    expect(m.nodes).toHaveLength(3);
    expect(m.nodes[0]).toMatchObject({ name: 'Online Store', status: 'ok', href: '#/applications/online-store' });
    const many = Array.from({ length: 12 }, (_, i) => ({ ...apps[0], id: `a${i}` }));
    expect(new Set(rippleModel(many, []).nodes.map(n => n.ring))).toEqual(new Set([1, 2]));
  });
  it('adds the origin when the snapshot lacks an origin impact', () => {
    const i = incidents()[0]; i.analysis.impacts = i.analysis.impacts.slice(1);
    expect(rippleModel(apps, [i]).nodes[0]).toMatchObject({ id: 'payments-db', ring: 0 });
  });
  it('lays nodes out deterministically inside the canvas', () => {
    const placed = rippleLayout([{ id: 'c', ring: 0 }, { id: 'a', ring: 1 }, { id: 'b', ring: 9 }]);
    expect(placed.find(p => p.id === 'c')).toMatchObject({ x: 260, y: 260 });
    placed.forEach(p => { expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(520); });
    expect(placed.find(p => p.id === 'b').ring).toBe(3);
  });
  it('renders an accessible summary and the call to action', () => {
    let opened = null;
    render(<RippleMap apps={apps} incidents={incidents()} onOpenIncident={id => { opened = id; }} />);
    expect(screen.getByRole('group', { name: /Payments database is not responding\. Payments: Having problems/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Checkout: Having problems' })).toHaveAttribute('href', `#/incidents/${incidents()[0].id}`);
    fireEvent.click(screen.getByRole('button', { name: 'See what happened' }));
    expect(opened).toBe(incidents()[0].id);
  });
  it('does not say all clear when an application is failing or unchecked', () => {
    const withState = state => [{ ...apps[2], checks: apps[2].checks.map(c => ({ ...c, state })) }];
    const { rerender } = render(<RippleMap apps={withState('DOWN')} incidents={[]} />);
    expect(screen.getByText('Problem')).toBeInTheDocument();
    rerender(<RippleMap apps={withState('UNKNOWN')} incidents={[]} />);
    expect(screen.getByText('Not all')).toBeInTheDocument();
  });
  it('renders the calm state', () => {
    const { container } = render(<RippleMap apps={apps} incidents={[]} />);
    expect(screen.getByRole('group', { name: 'Blast map. 3 applications, no problems reported.' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Warehouse System: No problems reported' })).toHaveAttribute('href', '#/applications/warehouse');
    expect(within(container).getByText('clear')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
