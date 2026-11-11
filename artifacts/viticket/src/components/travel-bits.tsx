import { Link } from 'wouter';
import { Bus, CarFront, Mountain, Clock, Users, ArrowRight } from 'lucide-react';
import type { Event, TravelDetails } from '@workspace/api-client-react';
import { EventImage } from '@/components/event-card';
import { ugx } from '@/lib/viticket';
import { KIND_META, arrival, duration, travelImage, ugDate, ugTime, type Kind } from '@/lib/travel';

export function KindIcon({ kind, className = 'w-4 h-4' }: { kind: string; className?: string }) {
  if (kind === 'Taxi') return <CarFront className={className} />;
  if (kind === 'Tour') return <Mountain className={className} />;
  return <Bus className={className} />;
}

export function RouteLine({ travel, startsAt, size = 'md' }: { travel: TravelDetails; startsAt: string; size?: 'md' | 'lg' }) {
  const big = size === 'lg';
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 md:gap-4">
      <div>
        <div className={`font-mono font-bold tabular-nums ${big ? 'text-3xl md:text-4xl' : 'text-2xl'}`}>{ugTime(startsAt)}</div>
        <div className="text-sm font-semibold truncate max-w-[9rem]">{travel.origin}</div>
      </div>
      <div className="relative flex flex-col items-center">
        <span className="text-[10.5px] font-mono text-[#7E9A88] mb-1 flex items-center gap-1"><Clock className="w-3 h-3" />{duration(travel.durationMinutes)}</span>
        <div className="relative w-full h-[2px] bg-[#213528] rounded-full overflow-hidden">
          <span className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-[#22C35D] to-transparent vt-travel-run" />
        </div>
        <div className="absolute -bottom-[3px] left-0 w-2 h-2 rounded-full bg-[#22C35D] shadow-[0_0_8px_#22C35D] -translate-y-[1px]" />
        <div className="absolute -bottom-[3px] right-0 w-2 h-2 rounded-full border-2 border-[#22C35D] bg-[#0B1410] -translate-y-[1px]" />
      </div>
      <div className="text-right">
        <div className={`font-mono font-bold tabular-nums text-[#B9CCBF] ${big ? 'text-3xl md:text-4xl' : 'text-2xl'}`}>{ugTime(arrival(startsAt, travel.durationMinutes))}</div>
        <div className="text-sm font-semibold truncate max-w-[9rem] ml-auto">{travel.destination}</div>
      </div>
    </div>
  );
}

export function TripCard({ trip, index = 0 }: { trip: Event & { travel: TravelDetails }; index?: number }) {
  const t = trip.travel;
  const low = trip.remaining > 0 && trip.remaining <= 5;
  const sold = trip.remaining <= 0;
  return (
    <Link
      href={`/travel/${trip.id}`}
      className="group vt-surface vt-rise relative overflow-hidden grid md:grid-cols-[200px_1fr_190px] hover:border-[#2f5a3a] transition-colors"
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
      data-testid={`card-trip-${trip.id}`}
    >
      <div className="relative h-28 md:h-auto overflow-hidden">
        <EventImage src={travelImage(t, trip.image)} alt={trip.title} className="transition-transform duration-700 group-hover:scale-105" />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#111D17]/90 md:to-[#111D17]" />
        <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#0B1410]/80 backdrop-blur border border-[#2a4d33] px-2.5 py-1 text-[11px] font-semibold text-[#9bd8ad]">
          <KindIcon kind={t.kind} className="w-3.5 h-3.5" />{KIND_META[t.kind as Kind]?.label ?? t.kind}
        </span>
      </div>
      <div className="p-4 md:p-5 min-w-0">
        <div className="flex items-center justify-between gap-3 text-xs text-[#7E9A88] mb-3">
          <span className="font-semibold uppercase tracking-[.12em]">{ugDate(trip.startsAt)}</span>
          <span className="truncate">{t.operator}</span>
        </div>
        <RouteLine travel={t} startsAt={trip.startsAt} />
        <div className="mt-3 text-xs text-[#7E9A88] truncate">Pickup: {t.pickup}</div>
      </div>
      <div className="p-4 md:p-5 md:border-l border-t md:border-t-0 border-dashed border-[#213528] flex md:flex-col items-center md:items-end justify-between gap-2">
        <div className="md:text-right">
          <div className="text-[11px] text-[#7E9A88]">per passenger</div>
          <div className="text-lg font-extrabold tracking-tight" data-testid={`text-trip-price-${trip.id}`}>{ugx(trip.price)}</div>
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs font-semibold flex items-center gap-1 ${sold ? 'text-[#f0857a]' : low ? 'text-amber-300' : 'text-[#9bd8ad]'}`} data-testid={`text-trip-left-${trip.id}`}>
            <Users className="w-3.5 h-3.5" />{sold ? 'Full' : `${trip.remaining} ${t.kind === 'Tour' ? 'places' : 'seats'} left`}
          </span>
          <span className="w-9 h-9 rounded-full grid place-items-center bg-[#1E3A24] text-[#22C35D] group-hover:bg-[#22C35D] group-hover:text-[#06110A] transition-colors">
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function TravelSummary({ travel, seats, quantity, compact = false }: { travel: TravelDetails; seats?: string[]; quantity?: number; compact?: boolean }) {
  const row = (label: string, value: string, testid: string, mono = false) => (
    <div className="min-w-0">
      <div className="vt-label mb-0.5">{label}</div>
      <div className={`font-semibold text-sm ${mono ? 'font-mono text-[#9bd8ad]' : ''} ${compact ? 'truncate' : ''}`} data-testid={testid}>{value}</div>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-3">
      {row('Route', `${travel.origin} to ${travel.destination}`, 'text-travel-route')}
      {row('Operator', `${travel.operator} (demo)`, 'text-travel-operator')}
      {row('Pickup', travel.pickup, 'text-travel-pickup')}
      {row('Drop-off', travel.dropoff, 'text-travel-dropoff')}
      {quantity != null && row('Passengers', String(quantity), 'text-travel-passengers')}
      {seats && seats.length > 0 && row('Seats', seats.join(', '), 'text-travel-seats', true)}
    </div>
  );
}
