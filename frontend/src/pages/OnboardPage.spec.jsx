import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OnboardPage, CopyBlock, MiniGraph } from './OnboardPage.jsx';

async function fillAbout(user, name = 'Online Store') {
  await user.type(screen.getByLabelText('Application name'), name);
  await user.click(screen.getByRole('radio', { name: /Amazon Web Services/ }));
}
const next = user => user.click(screen.getByRole('button', { name: 'Continue' }));

async function completeWizard(user) {
  await fillAbout(user);
  await next(user);
  await user.type(screen.getByLabelText('Service name'), 'Checkout');
  await user.type(screen.getByLabelText(/Health check address/), 'https://checkout.example.com/health');
  await user.click(screen.getByRole('button', { name: /Add another service/ }));
  const names = screen.getAllByLabelText('Service name');
  await user.type(names[1], 'Payments DB');
  await user.selectOptions(screen.getAllByLabelText('What kind of part is it?')[1], 'database');
  await next(user);
  await user.click(screen.getByRole('button', { name: 'Payments DB' }));
  await next(user);
  await next(user);
}

describe('OnboardPage', () => {
  it('blocks moving on until the About step is complete, with plain reasons', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await next(user);
    expect(screen.getByText('Give the app a name people will recognise.')).toBeInTheDocument();
    expect(screen.getByText('Choose where the app runs.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About the app', level: 2 })).toBeInTheDocument();
  });

  it('fills the app ID from the name and lets it be edited', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await user.type(screen.getByLabelText('Application name'), 'My Shop');
    expect(screen.getByLabelText('Application ID')).toHaveValue('my-shop');
    await user.clear(screen.getByLabelText('Application ID'));
    await user.type(screen.getByLabelText('Application ID'), 'Shop 2');
    expect(screen.getByLabelText('Application ID')).toHaveValue('shop-2');
  });

  it('rejects an ID that is already taken', async () => {
    const user = userEvent.setup();
    render(<OnboardPage existingIds={['online-store']} onSubmit={vi.fn()} />);
    await fillAbout(user);
    await next(user);
    expect(screen.getByText(/Another app already uses this ID/)).toBeInTheDocument();
  });

  it('checks service names and health addresses', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await fillAbout(user); await next(user);
    await next(user);
    expect(screen.getByText('Name this service.')).toBeInTheDocument();
    expect(screen.getByText(/Add the address the engine should check/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Service name'), 'Web');
    await user.type(screen.getByLabelText(/Health check address/), 'web.local');
    await next(user);
    expect(screen.getByText(/must be a full web address/)).toBeInTheDocument();
  });

  it('adds and removes services and updates the live preview', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await fillAbout(user); await next(user);
    await user.click(screen.getByRole('button', { name: /Add another service/ }));
    expect(screen.getAllByLabelText('Service name')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Remove service 2' }));
    expect(screen.getAllByLabelText('Service name')).toHaveLength(1);
    await user.type(screen.getByLabelText('Service name'), 'Checkout');
    const preview = screen.getByRole('complementary', { name: 'Live preview' });
    expect(within(preview).getByText('Online Store')).toBeInTheDocument();
    expect(within(preview).getByText('1 services · 0 connections')).toBeInTheDocument();
  });

  it('records connections, warns about loops and shows them in the preview', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await fillAbout(user); await next(user);
    await user.type(screen.getByLabelText('Service name'), 'A');
    await user.type(screen.getByLabelText(/Health check address/), 'https://a.io/h');
    await user.click(screen.getByRole('button', { name: /Add another service/ }));
    await user.type(screen.getAllByLabelText('Service name')[1], 'B');
    await user.type(screen.getAllByLabelText(/Health check address/)[1], 'https://b.io/h');
    await next(user);
    const [needsB, needsA] = [screen.getByRole('button', { name: 'B' }), screen.getByRole('button', { name: 'A' })];
    await user.click(needsB);
    expect(needsB).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Dependency preview: A needs B' })).toBeInTheDocument();
    await user.click(needsA);
    expect(screen.getByText(/need each other in a loop: a → b → a/)).toBeInTheDocument();
  });

  it('explains that one service is not enough for connections', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await fillAbout(user); await next(user);
    await user.type(screen.getByLabelText('Service name'), 'Only');
    await user.type(screen.getByLabelText(/Health check address/), 'https://o.io/h');
    await next(user);
    expect(screen.getByText(/Add at least two services/)).toBeInTheDocument();
  });

  it('shows OpenTelemetry settings and on-prem advice on the Monitoring step', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await user.type(screen.getByLabelText('Application name'), 'Warehouse');
    await user.click(screen.getByRole('radio', { name: /On-premises servers/ }));
    await next(user);
    await user.type(screen.getByLabelText('Service name'), 'Stock');
    await user.type(screen.getByLabelText(/Health check address/), 'http://10.0.0.2/health');
    await next(user); await next(user);
    expect(screen.getByText(/OTEL_SERVICE_NAME=stock/)).toBeInTheDocument();
    expect(screen.getByText(/Run the small collector agent inside that network/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Health checks only/ }));
    expect(screen.queryByText(/OTEL_SERVICE_NAME/)).not.toBeInTheDocument();
  });

  it('reviews everything, shows the onboarding file and submits the manifest', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async m => ({ app: { id: m.metadata.id }, savedTo: 'server' }));
    render(<OnboardPage onSubmit={onSubmit} />);
    await completeWizard(user);
    expect(screen.getByRole('heading', { name: 'Review', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Checkout, Payments DB')).toBeInTheDocument();
    expect(screen.getByText(/apps\/online-store\/production\.yaml/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Onboard application' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ id: 'online-store' }),
      services: [expect.objectContaining({ id: 'checkout', dependsOn: ['payments-db'] }), expect.objectContaining({ id: 'payments-db', type: 'database' })],
    }));
    expect(await screen.findByRole('heading', { name: 'Online Store is onboarded' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Online Store' })).toHaveAttribute('href', '#/applications/online-store');
    expect(screen.queryByText(/saved in this browser only/)).not.toBeInTheDocument();
  });

  it('warns when the app could only be saved in the browser, and can start over', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={async m => ({ app: { id: m.metadata.id }, savedTo: 'browser' })} />);
    await completeWizard(user);
    await user.click(screen.getByRole('button', { name: 'Onboard application' }));
    expect(await screen.findByText(/saved in this browser only/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Onboard another app' }));
    expect(screen.getByLabelText('Application name')).toHaveValue('');
  });

  it('reports a failed submission without losing the form', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={async () => { throw new Error('HTTP 500'); }} />);
    await completeWizard(user);
    await user.click(screen.getByRole('button', { name: 'Onboard application' }));
    expect(await screen.findByText('The application was not onboarded: HTTP 500')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Review', level: 2 })).toBeInTheDocument();
  });

  it('lets you jump back with the stepper and Change links, but not skip ahead', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /Review/ }));
    expect(screen.getByRole('heading', { name: 'About the app', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Choose where the app runs.')).toBeInTheDocument();
    await completeWizard(user);
    await user.click(screen.getAllByRole('button', { name: 'Change' })[2]);
    expect(screen.getByRole('heading', { name: 'Its services', level: 2 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Review/ }));
    expect(screen.getByRole('heading', { name: 'Review', level: 2 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Monitoring', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Monitoring/ })).toHaveAttribute('aria-current', 'step');
  });

  it('marks invalid fields for assistive technology', async () => {
    const user = userEvent.setup();
    render(<OnboardPage onSubmit={vi.fn()} />);
    await next(user);
    expect(screen.getByLabelText('Application name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Application name')).toHaveAccessibleDescription('Give the app a name people will recognise.');
  });
});

describe('CopyBlock', () => {
  it('copies text and offers a download', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    render(<CopyBlock text="hello: world" label="Copy file" downloadName="a.yaml" />);
    await user.click(screen.getByRole('button', { name: /Copy file/ }));
    expect(writeText).toHaveBeenCalledWith('hello: world');
    expect(await screen.findByRole('button', { name: /Copied/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Download/ }));
    expect(click).toHaveBeenCalled();
  });
  it('stays usable when the clipboard is blocked', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(<CopyBlock text="x" />);
    await user.click(screen.getByRole('button', { name: /Copy/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Copy/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Download/ })).not.toBeInTheDocument();
  });
});

describe('MiniGraph', () => {
  it('has an empty state', () => {
    render(<MiniGraph services={[{ id: '', name: '', dependsOn: [] }]} />);
    expect(screen.getByText('Services you add appear here.')).toBeInTheDocument();
  });
});
