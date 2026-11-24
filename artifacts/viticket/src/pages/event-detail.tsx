import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Clock, MapPin, Minus, Plus, Armchair, Users, Check, Pencil, Share2 } from 'lucide-react';
import { useGetEvent, getGetEventQueryKey, useGetPaymentConfig, useReserveTickets } from '@workspace/api-client-react';
import { EventImage, SaveButton } from '@/components/event-card';
import { ErrorState, Sk } from '@/components/layout';
import { SEAT_COLS, SEAT_ROWS, errMsg, eventDate, eventTime, pricing, refreshAll, ugx, usePageMeta } from '@/lib/viticket';
import { finitePoll } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@clerk/react';
import type { TicketTypeName } from '@workspace/api-client-react';

const TIER_DESCRIPTIONS: Record<TicketTypeName, string> = {
  Regular: 'General admission',
  VIP: 'Premium entry',
  VVIP: 'Top-tier access',
  Table: 'Price per table booking',
};

export default function EventDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id ?? '';
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: event, isLoading, isError, error, refetch } = useGetEvent(id, {
    query: { enabled: !!id, queryKey: getGetEventQueryKey(id), refetchInterval: finitePoll(15000) },
  });
  usePageMeta(event?.title ?? 'Event', event ? `${event.title} at ${event.venue}, ${event.city}. Tickets from ${ugx(event.price)}.` : undefined, event?.image);

  const [tier, setTier] = useState<TicketTypeName>('Regular');
  const [qty, setQty] = useState(1);
  const [seats, setSeats] = useState<string[]>([]);
  const reserve = useReserveTickets();
  const payment = useGetPaymentConfig();
  const { isSignedIn } = useAuth();
  useEffect(() => {
    if (event?.ticketTypes.length && !event.ticketTypes.some((ticket) => ticket.name === tier)) {
      setTier(event.ticketTypes[0].name);
    }
  }, [event?.id, event?.ticketTypes, tier]);
  const shareEvent = async () => {
    if (!event) return;
    const url = new URL(`/api/share/events/${encodeURIComponent(event.id)}`, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: event.title, text: `${event.title} · ${event.venue}, ${event.city}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Event link copied', description: 'The link includes a share preview with the event flyer.' });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(url);
        toast({ title: 'Event link copied', description: 'The link includes a share preview with the event flyer.' });
      } catch {
        toast({ title: 'Could not share event', description: 'Copy the event URL from your browser and share it.', variant: 'destructive' });
      }
    }
  };

  const reserved = useMemo(() => new Set(event?.reservedSeats ?? []), [event?.reservedSeats]);
  useEffect(() => {
    setSeats((s) => s.filter((x) => !reserved.has(x)));
  }, [reserved]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 md:px-8 pt-6">
        <Sk className="h-[42vh] w-full rounded-xl" />
        <div className="grid lg:grid-cols-[1fr_420px] gap-8 mt-8">
          <div className="space-y-3"><Sk className="h-10 w-3/4" /><Sk className="h-4 w-1/2" /><Sk className="h-32 w-full" /></div>
          <Sk className="h-96 w-full rounded-xl" />
        </div>
      </div>
    );
  }
  if (isError || !event) {
    return (
      <div className="mx-auto max-w-2xl px-4 pt-16">
        <ErrorState message={errMsg(error, 'We could not find that event.')} onRetry={() => refetch()} />
        <div className="text-center mt-6"><Link href="/events" className="text-[#22C35D] font-semibold">Back to all events</Link></div>
      </div>
    );
  }

  const chosenTier = event.ticketTypes.find((ticket) => ticket.name === tier) ?? event.ticketTypes[0];
  const unit = chosenTier?.price ?? event.price;
  const count = event.seated ? seats.length : qty;
  const maxQty = Math.min(8, event.remaining);
  const p = pricing(unit, count, event.serviceFeePercent);
  const soldOut = event.remaining <= 0;
  const canReserve = !!chosenTier && !soldOut && count >= 1 && count <= 8 && payment.data?.mode === 'live';

  const toggleSeat = (s: string) => {
    if (reserved.has(s)) return;
    const idx = SEAT_ROWS.indexOf(s[0]) * 10 + Number(s.slice(1));
    if (idx > event.capacity) return;
    setSeats((cur) => {
      if (cur.includes(s)) return cur.filter((x) => x !== s);
      if (cur.length >= 8) {
        toast({ title: 'Eight seats max', description: 'One booking can hold up to eight seats.' });
        return cur;
      }
      return [...cur, s];
    });
  };

  const submit = () => {
    if (!chosenTier) return;
    if (!isSignedIn) { navigate('/sign-in'); return; }
    reserve.mutate(
      {
        data: {
          eventId: event.id,
          tier: chosenTier.name,
          quantity: count,
          ...(event.seated ? { seats } : {}),
        },
      },
      {
        onSuccess: (order) => {
          refreshAll(qc);
          navigate(`/checkout/${order.id}`);
        },
        onError: (e) => {
          toast({ title: 'Could not hold those tickets', description: errMsg(e), variant: 'destructive' });
          refetch();
        },
      },
    );
  };

  return (
    <div>
      <section className="relative h-[52vh] md:h-[60vh] min-h-[340px] overflow-hidden">
        <EventImage src={event.image} alt={event.title} className="vt-kenburns" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1410] via-[#0B1410]/40 to-[#0B1410]/30" />
        <div className="absolute top-4 inset-x-0 mx-auto max-w-7xl px-4 md:px-8 flex justify-between">
            <button onClick={() => (window.history.length > 1 ? window.history.back() : navigate('/events'))} className="grid place-items-center w-10 h-10 rounded-md bg-black/40 backdrop-blur-md border border-white/15 active:scale-90 transition-transform" data-testid="button-back" aria-label="Back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex gap-2">
            <button onClick={shareEvent} className="h-10 px-3 inline-flex items-center gap-2 rounded-md bg-black/40 backdrop-blur-md border border-white/15 text-sm font-semibold hover:border-[#22C35D]/60" data-testid="button-share-event">
              <Share2 className="w-4 h-4" /><span className="hidden sm:inline">Share event</span>
            </button>
            {event.isOwned && (
              <Link href={`/organizer?edit=${event.id}`} className="h-10 px-4 inline-flex items-center gap-2 rounded-full bg-black/40 backdrop-blur-md border border-white/15 text-sm font-semibold" data-testid="link-edit-event"><Pencil className="w-4 h-4" />Edit</Link>
            )}
            <SaveButton id={event.id} className="w-10 h-10" />
          </div>
        </div>
        <div className="absolute bottom-0 inset-x-0 mx-auto max-w-7xl px-4 md:px-8 pb-8">
          <div className="vt-rise flex flex-wrap items-center gap-2 mb-3">
            <span className="vt-eyebrow">{event.category}</span>
            {event.featured && <span className="text-[10px] font-bold uppercase tracking-widest rounded-full px-2 py-0.5 bg-[#22C35D] text-[#06110A]">Featured</span>}
            {event.isOwned && <span className="text-[10px] font-bold uppercase tracking-widest rounded-full px-2 py-0.5 border border-[#22C35D]/50 text-[#22C35D]">Your event</span>}
          </div>
          <h1 className="vt-h1 max-w-4xl vt-rise" style={{ animationDelay: '60ms' }} data-testid="text-event-title">{event.title}</h1>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 md:px-8 grid lg:grid-cols-[1fr_440px] gap-10 mt-6">
        <div className="min-w-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { i: CalendarDays, l: 'Date', v: eventDate(event.startsAt, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) },
              { i: Clock, l: 'Doors', v: eventTime(event.startsAt) },
              { i: MapPin, l: 'Venue', v: `${event.venue}, ${event.city}` },
              { i: Users, l: 'Left', v: soldOut ? 'Sold out' : `${event.remaining} of ${event.capacity}` },
            ].map(({ i: Icon, l, v }) => (
              <div key={l} className="vt-surface p-4">
                <Icon className="w-4 h-4 text-[#22C35D]" />
                <div className="vt-label mt-3 mb-1">{l}</div>
                <div className="text-sm font-semibold leading-snug" data-testid={`text-detail-${l.toLowerCase()}`}>{v}</div>
              </div>
            ))}
          </div>
          <div className="mt-10">
            <h2 className="vt-h2">About the night</h2>
            <p className="mt-4 text-[#B9CCBF] leading-[1.75] whitespace-pre-line max-w-2xl" data-testid="text-description">{event.description}</p>
            <p className="mt-6 text-sm text-[#7E9A88]">Presented by <span className="text-[#E7EFE9] font-semibold">{event.organizer}</span></p>
          </div>

          {event.seated && (
            <div className="mt-12" id="seats">
              <div className="flex items-end justify-between mb-4">
                <div>
                  <h2 className="vt-h2">Choose your seats</h2>
                  <p className="text-sm text-[#7E9A88] mt-1">Tap seats to select. Ticket count follows your selection.</p>
                </div>
                <span className="text-sm font-semibold" data-testid="text-seat-count">{seats.length} / 8</span>
              </div>
              <div className="vt-surface p-4 md:p-6 overflow-x-auto no-scrollbar">
                <div className="min-w-[440px]">
                  <div className="mx-auto w-3/4 h-2 rounded-full bg-[#1E3A24]" />
                  <div className="text-center text-[10px] uppercase tracking-[0.3em] text-[#7E9A88] mt-2 mb-6">Stage</div>
                  <div className="space-y-2">
                    {SEAT_ROWS.map((r, ri) => (
                      <div key={r} className="flex items-center gap-2 justify-center">
                        <span className="w-4 text-[11px] font-mono text-[#5b7465]">{r}</span>
                        {SEAT_COLS.map((c) => {
                          const s = `${r}${c}`;
                          const beyond = ri * 10 + c > event.capacity;
                          const taken = reserved.has(s) || beyond;
                          const sel = seats.includes(s);
                          return (
                            <button
                              key={s}
                              type="button"
                              disabled={taken}
                              onClick={() => toggleSeat(s)}
                              data-testid={`seat-${s}`}
                              aria-label={`Seat ${s}${taken ? ' taken' : sel ? ' selected' : ''}`}
                              className={`${c === 6 ? 'ml-3' : ''} w-8 h-8 md:w-9 md:h-9 rounded-t-[10px] rounded-b-[4px] text-[10px] font-semibold transition-all duration-150 active:scale-90 ${
                                taken
                                  ? 'bg-[#16241c] text-[#3a5243] cursor-not-allowed'
                                  : sel
                                    ? 'bg-[#22C35D] text-[#06110A] scale-105'
                                    : 'bg-[#1E3A24] text-[#9bd8ad] hover:bg-[#2a5233] border border-[#2a4d33]'
                              }`}
                            >
                              {c}
                            </button>
                          );
                        })}
                        <span className="w-4 text-[11px] font-mono text-[#5b7465] text-right">{r}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-center gap-5 mt-6 text-xs text-[#7E9A88]">
                    <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[#1E3A24] border border-[#2a4d33]" />Open</span>
                    <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[#22C35D]" />Yours</span>
                    <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[#16241c]" />Taken</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BOOKING PANEL */}
        <aside className="lg:sticky lg:top-24 self-start">
          <div className="vt-surface p-5 md:p-6 shadow-[0_30px_60px_-30px_rgba(0,0,0,.6)]">
            <div className="vt-label">Ticket type</div>
            <div className="grid grid-cols-2 gap-2">
              {event.ticketTypes.map((ticket) => {
                const on = chosenTier?.name === ticket.name;
                return (
                  <button key={ticket.name} onClick={() => setTier(ticket.name)} aria-pressed={on} data-testid={`button-tier-${ticket.name}`} className={`relative text-left rounded-md border p-3.5 transition-all active:scale-[.98] ${on ? 'border-[#22C35D] bg-[#1E3A24]' : 'border-[#213528] hover:border-[#2f5a3a]'}`}>
                    {on && <Check className="absolute top-3 right-3 w-4 h-4 text-[#22C35D]" />}
                    <div className="text-sm font-semibold">{ticket.name}</div>
                    <div className="text-[15px] font-bold mt-1">{ugx(ticket.price)}</div>
                    <div className="text-[11px] text-[#7E9A88] mt-0.5">{TIER_DESCRIPTIONS[ticket.name]}</div>
                  </button>
                );
              })}
            </div>

            {event.seated ? (
              <div className="mt-5 flex items-start gap-3 rounded-lg bg-[#0B1410] border border-[#1a2b21] p-3.5">
                <Armchair className="w-4 h-4 text-[#22C35D] mt-0.5 shrink-0" />
                <div className="text-sm">
                  {seats.length ? (
                    <>
                      <span className="font-semibold">{seats.length} {seats.length === 1 ? 'seat' : 'seats'}: </span>
                      <span className="font-mono text-[#9bd8ad]" data-testid="text-selected-seats">{[...seats].sort().join(', ')}</span>
                    </>
                  ) : (
                    <span className="text-[#7E9A88]">Pick your seats on the map{' '}<a href="#seats" className="text-[#22C35D] lg:hidden">below</a></span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5">
                <div className="vt-label">Quantity</div>
                <div className="flex items-center justify-between rounded-lg border border-[#213528] p-1.5">
                  <button className="grid place-items-center w-10 h-10 rounded-md bg-[#1E3A24] active:scale-90 transition-transform disabled:opacity-30" disabled={qty <= 1} onClick={() => setQty((q) => q - 1)} data-testid="button-qty-minus" aria-label="Fewer"><Minus className="w-4 h-4" /></button>
                  <span className="text-lg font-bold tabular-nums" data-testid="text-quantity">{qty}</span>
                  <button className="grid place-items-center w-10 h-10 rounded-md bg-[#1E3A24] active:scale-90 transition-transform disabled:opacity-30" disabled={qty >= maxQty} onClick={() => setQty((q) => q + 1)} data-testid="button-qty-plus" aria-label="More"><Plus className="w-4 h-4" /></button>
                </div>
                <div className="text-[11px] text-[#7E9A88] mt-1.5">Up to {maxQty} per booking</div>
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-dashed border-[#213528] space-y-2 text-sm">
              <Row l={`${count} x ${chosenTier?.name ?? 'ticket'}`} v={ugx(p.subtotal)} />
              <Row l={`ViTicket system fee (${event.serviceFeePercent}%, from sale)`} v={ugx(p.fee)} />
              <div className="flex justify-between pt-2 text-base font-bold"><span>Total due</span><span data-testid="text-total">{ugx(p.total)}</span></div>
              <p className="text-[11px] leading-relaxed text-[#7E9A88]">{event.serviceFeePercent === 0 ? 'No ViTicket service fee is deducted from this sale.' : `The ${event.serviceFeePercent}% fee is deducted from the ticket sale, not added to your price. The organizer receives the remainder.`}</p>
            </div>

            <button className="vt-btn vt-primary w-full h-12 mt-5 text-[15px]" disabled={!canReserve || reserve.isPending || payment.isLoading || payment.isError} onClick={submit} data-testid="button-reserve">
              {payment.isLoading ? 'Checking checkout...' : payment.data?.mode !== 'live' || payment.isError ? 'Checkout unavailable' : reserve.isPending ? 'Holding your tickets...' : soldOut ? 'Sold out' : event.seated && !seats.length ? 'Select seats to continue' : !chosenTier ? 'No tickets available' : 'Hold tickets for 10 minutes'}
            </button>
            <p className="text-[11px] text-[#7E9A88] text-center mt-3 leading-relaxed">
              {payment.isError ? 'Payment availability could not be confirmed.' : payment.data?.mode !== 'live' ? 'Live checkout is temporarily unavailable. No payment has been taken.' : 'Tickets are issued only after payment is verified.'}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Row({ l, v, accent }: { l: string; v: string; accent?: boolean }) {
  return (
    <div className={`flex justify-between ${accent ? 'text-[#22C35D]' : 'text-[#B9CCBF]'}`}>
      <span>{l}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}
