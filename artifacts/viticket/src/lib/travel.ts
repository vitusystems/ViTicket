import type { Event, TravelDetails } from '@workspace/api-client-react';

export const UG_TZ = 'Africa/Kampala';
export const KINDS = ['Bus', 'Taxi', 'Tour'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_META: Record<Kind, { label: string; noun: string; blurb: string; image: string }> = {
  Bus: { label: 'Coach bus', noun: 'Bus', blurb: 'Intercity coaches with an assigned seat.', image: '/images/travel-bus.webp' },
  Taxi: { label: 'Shared taxi', noun: 'Taxi', blurb: 'Scheduled 14-seater runs. Book per seat, no dispatch.', image: '/images/travel-taxi.webp' },
  Tour: { label: 'Guided tour', noun: 'Tour', blurb: 'Day trips with a set itinerary and inclusions.', image: '/images/travel-tour.webp' },
};

export function ugDateKey(iso: string | number | Date) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: UG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function ugTime(iso: string | number | Date) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { timeZone: UG_TZ, hour: '2-digit', minute: '2-digit' });
}
export function ugDate(iso: string | number | Date, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { timeZone: UG_TZ, ...opts });
}
export function arrival(iso: string, minutes: number) {
  return new Date(new Date(iso).getTime() + minutes * 60000).toISOString();
}
export function duration(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? ` ${String(m).padStart(2, '0')}m` : ''}` : `${m}m`;
}
export function isTravel(e: Event): e is Event & { travel: TravelDetails } {
  return !!e.travel;
}
export function seatIds(capacity: number) {
  return Array.from({ length: capacity }, (_, i) => `${String.fromCharCode(65 + Math.floor(i / 10))}${(i % 10) + 1}`);
}
export function travelImage(t?: TravelDetails, src?: string) {
  if (src && src.startsWith('/images/travel-')) return src;
  return t ? KIND_META[t.kind as Kind]?.image ?? src : src;
}
