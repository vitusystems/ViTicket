import { useMemo, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Minus, Plus, MapPin, Flag, Check, Info, Route as RouteIcon, Building2 } from 'lucide-react';
import { useGetEvent, getGetEventQueryKey, useGetPaymentConfig, useReserveTickets } from '@workspace/api-client-react';
import { EmptyState, ErrorState, Sk } from '@/components/layout';
import { EventImage } from '@/components/event-card';
import { KindIcon, RouteLine } from '@/components/travel-bits';
import { errMsg, pricing, refreshAll, ugx, usePageMeta } from '@/lib/viticket';
import { KIND_META, arrival, duration, seatIds, travelImage, ugDate, ugTime, type Kind } from '@/lib/travel';
import { useToast } from '@/hooks/use-toast';

export default function TravelDetail() {
  const { id = '' } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { isSignedIn } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const ev = useGetEvent(id, { query: { enabled: !!id, queryKey: getGetEventQueryKey(id), refetchInterval: 15000 } });
  const reserve = useReserveTickets();
  const payment = useGetPaymentConfig();
  const [qty, setQty] = useState(1);
  const [seats, setSeats] = useState<string[]>([]);
  const trip = ev.data;
  const t = trip?.travel;
  usePageMeta(
    t ? `${t.origin} to ${t.destination}` : 'Trip',
    t && trip ? `${KIND_META[t.kind as Kind]?.label ?? t.kind} by ${t.operator}, ${ugDate(trip.startsAt)} at ${ugTime(trip.startsAt)} EAT. ${ugx(trip.price)} per passenger.` : 'Trip details and seat booking on viticket.',
    t ? travelImage(t, trip?.image) : undefined,
  );

  const taken = useMemo(() => new Set(trip?.reservedSeats ?? []), [trip?.reservedSeats]);
  const maxQty = Math.max(0, Math.min(8, trip?.remaining ?? 0));

  if (ev.isLoading) {
    return <div className="mx-auto max-w-6xl px-4 md:px-8 pt-8 space-y-6"><Sk className="h-64 w-full rounded-xl" /><div className="grid md:grid-cols-[1fr_380px] gap-8"><Sk className="h-96" /><Sk className="h-80" /></div></div>;
  }
  if (ev.isError) return <div className="mx-auto max-w-xl px-4 pt-16"><ErrorState message={errMsg(ev.error)} onRetry={() => ev.refetch()} /></div>;
  if (!trip || !t) {
    return <div className="mx-auto max-w-xl px-4 pt-16"><EmptyState icon={<RouteIcon className="w-6 h-6" />} title="That trip isn't on the timetable" body="It may have departed or never existed. Pick another departure." action={<Link href="/travel" className="vt-btn vt-primary" data-testid="link-back-travel">Browse travel</Link>} /></div>;
  }

  const seated = trip.seated && t.kind !== 'Tour';
  const departed = new Date(trip.startsAt).getTime() <= Date.now();
  const q = Math.min(qty, Math.max(1, maxQty));
  const chosen = seats.filter((s) => !taken.has(s)).slice(0, q);
  const ready = maxQty > 0 && !departed && (!seated || chosen.length === q) && payment.data?.mode === 'live';
  const price = pricing(trip.price, q);

  const toggleSeat = (s: string) => {
    if (taken.has(s)) return;
    setSeats((cur) => cur.includes(s) ? cur.filter((x) => x !== s) : cur.length >= q ? [...cur.slice(1), s] : [...cur, s]);
  };
  const changeQty = (n: number) => {
    const v = Math.max(1, Math.min(maxQty, n));
    setQty(v);
    setSeats((cur) => cur.slice(0, v));
  };
  const submit = () => {
    if (!isSignedIn) { navigate('/sign-in'); return; }
    if (!ready) return;
    reserve.mutate({ data: { eventId: trip.id, tier: 'Regular', quantity: q, ...(seated ? { seats: chosen } : {}) } }, {
      onSuccess: (order) => { refreshAll(qc); navigate(`/checkout/${order.id}`); },
      onError: (e) => { toast({ title: 'Could not hold those seats', description: errMsg(e), variant: 'destructive' }); ev.refetch(); setSeats([]); },
    });
  };

  return (
    <div className="pb-28 md:pb-0">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0"><EventImage src={travelImage(t, trip.image)} alt={trip.title} className="vt-kenburns opacity-60" /></div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B1410]/30 via-[#0B1410]/75 to-[#0B1410]" />
        <div className="relative mx-auto max-w-6xl px-4 md:px-8 pt-6 pb-8 md:pt-10 md:pb-12">
          <Link href="/travel" className="inline-flex items-center gap-1.5 text-sm text-[#B9CCBF] hover:text-[#E7EFE9]" data-testid="link-back-travel"><ArrowLeft className="w-4 h-4" />All departures</Link>
          <div className="mt-10 md:mt-16 flex flex-wrap items-center gap-2 vt-rise">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22C35D]/40 bg-[#1E3A24]/80 px-3 py-1 text-xs font-semibold text-[#9bd8ad]"><KindIcon kind={t.kind} className="w-3.5 h-3.5" />{KIND_META[t.kind as Kind]?.label ?? t.kind}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2a4d33] bg-[#0f1a14]/80 px-3 py-1 text-xs text-[#B9CCBF]"><Building2 className="w-3.5 h-3.5" />{t.operator}</span>
          </div>
          <h1 className="vt-h1 mt-4 max-w-4xl vt-rise" style={{ animationDelay: '60ms' }} data-testid="text-trip-title">{trip.title}</h1>
          <div className="mt-8 max-w-2xl vt-surface bg-[#111D17]/85 backdrop-blur p-5 vt-rise" style={{ animationDelay: '120ms' }}>
            <div className="text-xs uppercase tracking-[.14em] text-[#7E9A88] mb-3 font-semibold">{ugDate(trip.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })} · Uganda time</div>
            <RouteLine travel={t} startsAt={trip.startsAt} size="lg" />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 md:px-8 grid md:grid-cols-[1fr_380px] gap-8 md:gap-12 mt-4">
        <div className="space-y-10 min-w-0">
          <section>
            <h2 className="vt-label mb-4">Your journey</h2>
            <ol className="relative border-l-2 border-dashed border-[#213528] ml-2 space-y-6">
              <li className="pl-6 relative">
                <span className="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full bg-[#22C35D] shadow-[0_0_12px_#22C35D] grid place-items-center"><MapPin className="w-2.5 h-2.5 text-[#06110A]" /></span>
                <div className="font-mono text-sm text-[#22C35D]">{ugTime(trip.startsAt)} EAT</div>
                <div className="font-bold">Pickup · {t.pickup}</div>
                <div className="text-sm text-[#7E9A88]">{t.origin}. Arrive {t.kind === 'Taxi' ? '20' : '30'} minutes early. Tickets are issued after payment is verified.</div>
              </li>
              {t.kind === 'Tour' && t.itinerary.map((step, i) => (
                <li key={i} className="pl-6 relative" data-testid={`text-itinerary-${i}`}>
                  <span className="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full border-2 border-[#22C35D] bg-[#0B1410]" />
                  <div className="text-xs font-mono text-[#7E9A88]">Stop {i + 1}</div>
                  <div className="text-[#E7EFE9]">{step}</div>
                </li>
              ))}
              <li className="pl-6 relative">
                <span className="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full border-2 border-[#22C35D] bg-[#0B1410] grid place-items-center"><Flag className="w-2 h-2 text-[#22C35D]" /></span>
                <div className="font-mono text-sm text-[#B9CCBF]">around {ugTime(arrival(trip.startsAt, t.durationMinutes))} EAT · {duration(t.durationMinutes)}</div>
                <div className="font-bold">Drop-off · {t.dropoff}</div>
                <div className="text-sm text-[#7E9A88]">{t.kind === 'Tour' ? `Return to ${t.origin}` : t.destination}. Times are scheduled estimates.</div>
              </li>
            </ol>
          </section>

          {t.amenities.length > 0 && (
            <section>
              <h2 className="vt-label mb-3">{t.kind === 'Tour' ? 'What is included' : 'On board'}</h2>
              <div className="flex flex-wrap gap-2">
                {t.amenities.map((a) => <span key={a} className="inline-flex items-center gap-1.5 rounded-full border border-[#213528] bg-[#111D17] px-3 py-1.5 text-sm text-[#B9CCBF]" data-testid={`text-amenity-${a}`}><Check className="w-3.5 h-3.5 text-[#22C35D]" />{a}</span>)}
              </div>
            </section>
          )}

          <section>
            <h2 className="vt-label mb-3">About this trip</h2>
            <p className="text-[#B9CCBF] leading-relaxed whitespace-pre-line">{trip.description}</p>
          </section>

          {seated && maxQty > 0 && !departed && (
            <section>
              <div className="flex items-end justify-between mb-4">
                <div>
                  <h2 className="vt-h2">Pick {q === 1 ? 'a seat' : `${q} seats`}</h2>
                  <p className="text-sm text-[#7E9A88] mt-1">One seat per passenger. {chosen.length}/{q} chosen.</p>
                </div>
                <div className="flex gap-3 text-[11px] text-[#7E9A88]">
                  <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-[3px] border border-[#2f5a3a] bg-[#111D17]" />Open</span>
                  <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-[3px] bg-[#22C35D]" />Yours</span>
                  <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-[3px] bg-[#1a2620]" />Taken</span>
                </div>
              </div>
              <VehicleMap kind={t.kind} capacity={trip.capacity} taken={taken} chosen={chosen} onToggle={toggleSeat} />
            </section>
          )}
        </div>

        <aside className="md:sticky md:top-24 self-start">
          <div className="vt-surface overflow-hidden">
            <div className="p-5 border-b border-dashed border-[#213528]">
              <div className="text-xs text-[#7E9A88]">Fare per passenger</div>
              <div className="text-3xl font-extrabold tracking-tight" data-testid="text-fare">{ugx(trip.price)}</div>
              <div className={`mt-1 text-sm font-semibold ${maxQty === 0 ? 'text-[#f0857a]' : trip.remaining <= 5 ? 'text-amber-300' : 'text-[#9bd8ad]'}`} data-testid="text-remaining">
                {departed ? 'This departure has left' : maxQty === 0 ? 'Fully booked' : `${trip.remaining} of ${trip.capacity} ${t.kind === 'Tour' ? 'places' : 'seats'} open`}
              </div>
            </div>
            <div className="p-5 space-y-5">
              <div className="flex items-center justify-between">
                <div><div className="font-semibold">Passengers</div><div className="text-xs text-[#7E9A88]">Up to 8 per booking</div></div>
                <div className="flex items-center gap-1 rounded-full border border-[#213528] p-1">
                  <button className="w-9 h-9 rounded-full grid place-items-center hover:bg-[#1E3A24] disabled:opacity-30 active:scale-90 transition" onClick={() => changeQty(q - 1)} disabled={q <= 1 || maxQty === 0} aria-label="Fewer passengers" data-testid="button-qty-minus"><Minus className="w-4 h-4" /></button>
                  <span className="w-8 text-center font-mono text-lg font-bold tabular-nums" data-testid="text-qty">{maxQty === 0 ? 0 : q}</span>
                  <button className="w-9 h-9 rounded-full grid place-items-center hover:bg-[#1E3A24] disabled:opacity-30 active:scale-90 transition" onClick={() => changeQty(q + 1)} disabled={q >= maxQty} aria-label="More passengers" data-testid="button-qty-plus"><Plus className="w-4 h-4" /></button>
                </div>
              </div>
              {seated && chosen.length > 0 && <div className="text-sm">Seats <span className="font-mono text-[#9bd8ad]" data-testid="text-selected-seats">{chosen.join(', ')}</span></div>}
              <div className="space-y-1.5 text-sm text-[#B9CCBF]">
                <div className="flex justify-between"><span>{q} x Regular fare</span><span>{ugx(price.subtotal)}</span></div>
                <div className="flex justify-between"><span>Viticket system fee (6%, from sale)</span><span>{ugx(price.fee)}</span></div>
                <div className="flex justify-between font-bold text-[#E7EFE9] text-base pt-1"><span>Total due</span><span data-testid="text-estimate">{ugx(price.total)}</span></div>
                <div className="text-[11px] leading-relaxed text-[#7E9A88]">The 6% fee is deducted from the fare, not added to your price. The operator receives the remaining 94%.</div>
              </div>
              <button className="vt-btn vt-primary w-full h-12 text-[15px]" disabled={!ready || reserve.isPending || payment.isLoading || payment.isError} onClick={submit} data-testid="button-reserve-trip">
                {payment.isLoading ? 'Checking checkout...' : payment.data?.mode !== 'live' || payment.isError ? 'Checkout unavailable' : reserve.isPending ? 'Holding seats...' : departed || maxQty === 0 ? 'Not available' : seated && chosen.length < q ? `Choose ${q - chosen.length} more seat${q - chosen.length === 1 ? '' : 's'}` : 'Hold for 10 minutes'}
              </button>
              <div className="flex gap-2 text-[11px] text-[#7E9A88] leading-relaxed"><Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />{payment.isError ? 'Payment availability could not be confirmed.' : payment.data?.mode !== 'live' ? 'Live checkout is temporarily unavailable. No payment has been taken.' : 'Tickets are issued only after payment is verified. Check departure and pickup details before travel.'}</div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function VehicleMap({ kind, capacity, taken, chosen, onToggle }: { kind: string; capacity: number; taken: Set<string>; chosen: string[]; onToggle: (s: string) => void }) {
  const ids = seatIds(capacity);
  const perRow = kind === 'Taxi' ? 3 : 4;
  const rows: string[][] = [];
  for (let i = 0; i < ids.length; i += perRow) rows.push(ids.slice(i, i + perRow));
  const aisle = kind === 'Taxi' ? 1 : 2;
  return (
    <div className="mx-auto max-w-[320px] rounded-[28px_28px_18px_18px] border-2 border-[#213528] bg-[#0e1813] p-4 pt-3 relative">
      <div className="flex items-center justify-between mb-4 px-1 text-[10px] uppercase tracking-[.14em] text-[#7E9A88]">
        <span className="w-8 h-8 rounded-full border-2 border-[#2a4d33] grid place-items-center" aria-label="Driver"><span className="w-3 h-3 rounded-full bg-[#2a4d33]" /></span>
        <span>Front · door</span>
      </div>
      <div className="space-y-2">
        {rows.map((r, ri) => (
          <div key={ri} className="flex justify-center gap-2">
            {r.map((s, si) => {
              const off = taken.has(s);
              const on = chosen.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  disabled={off}
                  onClick={() => onToggle(s)}
                  aria-pressed={on}
                  aria-label={`Seat ${s}${off ? ', taken' : ''}`}
                  data-testid={`seat-${s}`}
                  className={`w-11 h-10 rounded-[8px_8px_4px_4px] text-[10.5px] font-mono font-semibold transition-all duration-150 ${si === aisle - 1 && r.length > aisle ? 'mr-5' : ''} ${off ? 'bg-[#1a2620] text-[#3c5446] cursor-not-allowed' : on ? 'bg-[#22C35D] text-[#06110A] shadow-[0_0_14px_rgba(34,195,93,.6)] scale-105' : 'bg-[#111D17] border border-[#2f5a3a] text-[#9bb7a5] hover:border-[#22C35D] hover:text-[#E7EFE9] active:scale-90'}`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-4 h-1.5 rounded-full bg-[#1a2b21]" />
    </div>
  );
}
