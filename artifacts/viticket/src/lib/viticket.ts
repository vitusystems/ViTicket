import { useCallback, useEffect, useState } from 'react';
import type { QueryClient } from '@tanstack/react-query';

export const FALLBACK_IMAGE = '/images/hero-festival.webp';
export const PRESET_IMAGES = [
  { src: '/images/hero-festival.webp', label: 'Festival' },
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

export function pricing(unit: number, qty: number, promo: string) {
  const subtotal = unit * qty;
  const discount = promo.trim().toUpperCase() === 'VITI10' ? Math.round(subtotal * 0.1) : 0;
  const fee = Math.round((subtotal - discount) * 0.05);
  return { subtotal, discount, fee, total: subtotal - discount + fee };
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

export function usePageMeta(title: string, description?: string) {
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
  }, [title, description]);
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
