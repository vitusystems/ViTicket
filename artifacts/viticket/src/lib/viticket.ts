import { useCallback, useEffect, useState } from 'react';
import type { QueryClient } from '@tanstack/react-query';

export const FALLBACK_IMAGE = '/images/rooftop.webp';
export const PRESET_IMAGES = [
  { src: '/images/jazz.webp', label: 'Jazz garden' },
  { src: '/images/afrobeats.webp', label: 'Club night' },
  { src: '/images/theatre.webp', label: 'Theatre' },
  { src: '/images/rooftop.webp', label: 'Rooftop' },
  { src: '/images/football.webp', label: 'Stadium' },
];

export const SEAT_ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const SEAT_COLS = Array.from({ length: 10 }, (_, i) => i + 1);

export function ugx(n: number | undefined | null) {
  return 'UGX ' + Math.round(n ?? 0).toLocaleString('en-UG');
}

export function eventDate(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', opts);
}
export function eventTime(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function pricing(unit: number, qty: number, serviceFeePercent = 6) {
  const subtotal = unit * qty;
  const fee = Math.round(subtotal * serviceFeePercent / 100);
  return { subtotal, fee, total: subtotal };
}

export function errMsg(e: unknown, fallback = 'Something went wrong. Please try again.') {
  const d = (e as { data?: { error?: unknown } } | null)?.data;
  if (d && typeof d.error === 'string' && d.error) return d.error;
  if (e instanceof Error && e.message) return e.message.replace(/^HTTP \d+[^:]*:\s*/, '');
  return fallback;
}

export function refreshAll(qc: QueryClient) {
  return qc.invalidateQueries();
}

export function usePageMeta(title: string, description?: string, image?: string) {
  useEffect(() => {
    document.title = title ? `${title} · viticket` : 'viticket';
    if (description) {
      let m = document.querySelector('meta[name="description"]');
      if (!m) {
        m = document.createElement('meta');
        m.setAttribute('name', 'description');
        document.head.appendChild(m);
      }
      m.setAttribute('content', description);
    }
    const full = title ? `${title} · viticket` : 'viticket';
    const set = (attr: string, key: string, val: string) => {
      let t = document.querySelector(`meta[${attr}="${key}"]`);
      if (!t) { t = document.createElement('meta'); t.setAttribute(attr, key); document.head.appendChild(t); }
      t.setAttribute('content', val);
    };
    set('property', 'og:title', full);
    set('name', 'twitter:title', full);
    set('property', 'og:url', window.location.href);
    if (description) { set('property', 'og:description', description); set('name', 'twitter:description', description); }
    const abs = new URL(image || '/images/vitickets-neon-orbit.png', window.location.origin).href;
    set('property', 'og:image', abs);
    set('name', 'twitter:image', abs);
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', window.location.href);
  }, [title, description, image]);
}

const SAVED_KEY = 'viticket:saved';
function readSaved(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function useSaved() {
  const [saved, setSaved] = useState<string[]>(readSaved);
  useEffect(() => {
    const sync = () => setSaved(readSaved());
    window.addEventListener('viticket-saved', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('viticket-saved', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const toggle = useCallback((id: string) => {
    const cur = readSaved();
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('viticket-saved'));
  }, []);
  return { saved, toggle, isSaved: (id: string) => saved.includes(id) };
}

export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

// Keep shared inventory fresh for as long as the page is in use.
// React Query pauses this interval in background tabs by default.
export function finitePoll(ms: number) {
  return ms;
}
