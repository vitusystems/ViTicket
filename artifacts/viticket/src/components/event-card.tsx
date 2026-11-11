import { Link } from 'wouter';
import { Heart, MapPin, Armchair } from 'lucide-react';
import type { Event } from '@workspace/api-client-react';
import { FALLBACK_IMAGE, eventDate, eventTime, ugx, useSaved } from '@/lib/viticket';

export function SaveButton({ id, className = '' }: { id: string; className?: string }) {
  const { isSaved, toggle } = useSaved();
  const on = isSaved(id);
  return (
    <button
      type="button"
      aria-label={on ? 'Remove from saved' : 'Save event'}
      data-testid={`button-save-${id}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(id);
      }}
      className={`grid place-items-center w-9 h-9 rounded-full backdrop-blur-md border transition-all active:scale-90 ${on ? 'bg-[#22C35D] border-[#22C35D] text-[#06110A] shadow-[0_0_16px_rgba(34,195,93,.6)]' : 'bg-black/35 border-white/15 text-white hover:bg-black/55'} ${className}`}
    >
      <Heart className="w-4 h-4" fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

export function EventImage({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) {
  const imageSrc = src && !src.endsWith('/hero-festival.webp') ? src : FALLBACK_IMAGE;
  return (
    <img
      src={imageSrc}
      alt={alt}
      loading="lazy"
      onError={(e) => {
        if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
      }}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

export function EventCard({ event, variant = 'default' }: { event: Event; variant?: 'default' | 'wide' }) {
  const low = event.remaining > 0 && event.remaining <= Math.max(10, event.capacity * 0.1);
  const soldOut = event.remaining <= 0;
  return (
    <Link href={`/events/${event.id}`} data-testid={`card-event-${event.id}`} className="group block">
      <div className={`relative overflow-hidden rounded-xl bg-[#111D17] border border-[#1a2b21] transition-all duration-300 group-hover:border-[#2a4d33] group-hover:-translate-y-1 group-hover:shadow-[0_18px_40px_-18px_rgba(34,195,93,.35)] ${variant === 'wide' ? 'aspect-[16/10]' : 'aspect-[4/5]'}`}>
        <EventImage src={event.image} alt={event.title} className="transition-transform duration-700 group-hover:scale-[1.05]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1410] via-[#0B1410]/30 to-transparent" />
        <div className="absolute top-3 left-3 flex flex-col items-center rounded-lg bg-[#0B1410]/80 backdrop-blur-md border border-white/10 px-2.5 py-1.5 leading-none">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-[#22C35D]">{eventDate(event.startsAt, { month: 'short' })}</span>
          <span className="text-xl font-extrabold mt-0.5">{eventDate(event.startsAt, { day: 'numeric' })}</span>
        </div>
        <SaveButton id={event.id} className="absolute top-3 right-3" />
        <div className="absolute bottom-0 inset-x-0 p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9bd8ad]">
            {event.category}
            {event.seated && (
              <span className="inline-flex items-center gap-1 text-[#7E9A88]"><Armchair className="w-3 h-3" />Seated</span>
            )}
          </div>
          <h3 className="mt-1.5 text-lg font-bold leading-snug tracking-tight line-clamp-2">{event.title}</h3>
          <div className="mt-1.5 flex items-center gap-1 text-[13px] text-[#9fb5a7]">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{event.venue}, {event.city}</span>
            <span className="text-[#5b7465]">·</span>
            <span>{eventTime(event.startsAt)}</span>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm"><span className="text-[#7E9A88]">from </span><span className="font-bold">{ugx(event.price)}</span></span>
            {soldOut ? (
              <span className="text-[11px] font-semibold text-[#f0857a]">Sold out</span>
            ) : low ? (
              <span className="text-[11px] font-semibold text-amber-300">{event.remaining} left</span>
            ) : null}
          </div>
        </div>
      </div>
    </Link>
  );
}

export function EventCardSkeleton() {
  return <div className="aspect-[4/5] rounded-xl bg-[#111D17] border border-[#1a2b21] vt-pulse" />;
}
