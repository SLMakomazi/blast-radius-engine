import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HelpPage } from './HelpPage.jsx';

describe('HelpPage', () => {
  it('explains every colour and the key words', () => {
    render(<HelpPage />);
    for (const label of ['Not responding', 'Having problems', 'Could be affected', 'Not enough data', 'No problems reported']) expect(screen.getByText(label)).toBeInTheDocument();
    for (const term of ['Blast radius', 'Health check', 'Onboarding']) expect(screen.getByText(term)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How an application gets onboarded' })).toBeInTheDocument();
  });
});
