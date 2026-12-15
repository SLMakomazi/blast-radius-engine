import { useEffect, useState } from 'react';

/** Parses "#/applications/online-store" into { page: 'applications', id: 'online-store' }. */
export function parseHash(hash = '') {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
  const page = parts[0] || 'overview';
  const known = ['overview', 'applications', 'onboard', 'incidents', 'help'];
  return { page: known.includes(page) ? page : 'not-found', id: parts[1] || null };
}

export function hrefFor(page, id) {
  if (page === 'overview') return '#/';
  return `#/${page}${id ? `/${encodeURIComponent(id)}` : ''}`;
}

export function navigate(page, id) {
  window.location.hash = hrefFor(page, id);
}

export function useHashRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
