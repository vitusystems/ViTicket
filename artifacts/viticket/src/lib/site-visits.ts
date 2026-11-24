import type { SiteVisitRoute } from '@workspace/api-client-react';

const STORAGE_KEY = 'viticket:site-visitor-v1';
const VISITOR_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VISITOR_ID_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
let fallbackVisitorId: string | null = null;

function createVisitorId() {
  return window.crypto.randomUUID();
}

export function getWebVisitorId() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as { id?: unknown; createdAt?: unknown };
      if (
        typeof parsed.id === 'string' &&
        VISITOR_ID_PATTERN.test(parsed.id) &&
        typeof parsed.createdAt === 'number' &&
        Date.now() - parsed.createdAt < VISITOR_ID_MAX_AGE_MS
      ) return parsed.id;
    }
    const id = createVisitorId();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ id, createdAt: Date.now() }));
    return id;
  } catch {
    try {
      return fallbackVisitorId ??= createVisitorId();
    } catch {
      return null;
    }
  }
}

export function classifyWebVisitPath(rawPath: string): SiteVisitRoute | null {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  let path = rawPath.split('?')[0] || '/';
  if (base && base !== '/' && (path === base || path.startsWith(`${base}/`))) {
    path = path.slice(base.length) || '/';
  }
  path = path.replace(/\/+$/, '') || '/';

  if (path === '/') return 'home';
  if (path === '/events') return 'events';
  if (/^\/events\/[^/]+$/.test(path)) return 'event_detail';
  if (path === '/travel') return 'travel';
  if (/^\/travel\/[^/]+$/.test(path)) return 'travel_detail';
  if (path === '/help') return 'help';
  if (path === '/documentation') return 'documentation';
  if (path === '/sign-in' || path.startsWith('/sign-in/')) return 'sign_in';
  if (path === '/sign-up' || path.startsWith('/sign-up/')) return 'sign_up';
  return null;
}
