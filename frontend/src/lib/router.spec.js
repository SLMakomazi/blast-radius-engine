import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { parseHash, hrefFor, navigate, useHashRoute } from './router.js';

describe('router', () => {
  it.each([
    ['', { page: 'overview', id: null }], ['#/', { page: 'overview', id: null }],
    ['#/applications/online%20store', { page: 'applications', id: 'online store' }],
    ['#/incidents/abc?x=1', { page: 'incidents', id: 'abc' }], ['#/nope', { page: 'not-found', id: null }],
  ])('parseHash(%s)', (hash, out) => expect(parseHash(hash)).toEqual(out));
  it('builds links', () => {
    expect(hrefFor('overview')).toBe('#/');
    expect(hrefFor('applications', 'a b')).toBe('#/applications/a%20b');
    expect(hrefFor('onboard')).toBe('#/onboard');
  });
  it('follows hash changes', async () => {
    const { result } = renderHook(() => useHashRoute());
    expect(result.current.page).toBe('overview');
    await act(async () => { navigate('incidents', 'i1'); window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(result.current).toEqual({ page: 'incidents', id: 'i1' });
  });
});
