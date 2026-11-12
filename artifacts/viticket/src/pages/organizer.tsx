import { useEffect, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { Plus, Pencil, Users, ScanLine, CalendarPlus, Lock, DoorOpen } from 'lucide-react';
import { useGetOrganizerSummary, getGetOrganizerSummaryQueryKey, useListEvents } from '@workspace/api-client-react';
import type { Event } from '@workspace/api-client-react';
import { EmptyState, ErrorState, PageHeader, Sk } from '@/components/layout';
import { EventImage } from '@/components/event-card';
import { EventFormSheet } from '@/components/event-form';
import { eventDate, ugx, usePageMeta } from '@/lib/viticket';

export default function Organizer() {
  usePageMeta('Organizer', 'Event sales summary and event management.');
  const summary = useGetOrganizerSummary(undefined, { query: { queryKey: getGetOrganizerSummaryQueryKey(), refetchInterval: 20000 } });
  const all = useListEvents();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Event | null>(null);
  const qs = new URLSearchParams(useSearch());
  const editId = qs.get('edit');

  useEffect(() => {
    if (!editId || !all.data) return;
    const ev = all.data.find((e) => e.id === editId && e.isOwned);
    if (ev) { setEditing(ev); setOpen(true); }
  }, [editId, all.data]);

  const s = summary.data;
  const mine = (all.data ?? []).filter((e) => e.isOwned);
  const stats = s ? [
    { l: 'Organizer share (94%)', v: ugx(s.revenue), sub: 'After viticket’s 6% system fee' },
    { l: 'Tickets sold', v: s.ticketCount.toLocaleString(), sub: `${s.checkedInCount} checked in` },
    { l: 'Your events', v: String(s.eventCount), sub: 'Live in the catalogue' },
    { l: 'Refund requests', v: String(s.refundCount), sub: s.refundCount ? 'Needs a look' : 'All quiet' },
  ] : [];

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Organizer" title="Your nights, at a glance" sub="Figures cover only events you created with this account. Automatic transfers are paused until MarzPay live disbursement access is verified."
        action={<button className="vt-btn vt-primary" onClick={() => { setEditing(null); setOpen(true); }} data-testid="button-new-event"><Plus className="w-4 h-4" />New event</button>} />

      <div className="flex gap-2 mt-6 overflow-x-auto no-scrollbar">
        <Link href="/organizer/attendees" className="vt-chip" data-testid="link-attendees"><Users className="w-4 h-4" />Guest list</Link>
        <Link href="/check-in" className="vt-chip" data-testid="link-door"><ScanLine className="w-4 h-4" />Door check-in</Link>
        <Link href="/organizer/gates" className="vt-chip" data-testid="link-gates"><DoorOpen className="w-4 h-4" />Door team</Link>
        <Link href="/organizer/team" className="vt-chip" data-testid="link-team"><Users className="w-4 h-4" />Event team</Link>
        <Link href="/organizer/payouts" className="vt-chip" data-testid="link-payouts">Settlements</Link>
      </div>

      {summary.isError ? (
        <div className="mt-8"><ErrorState onRetry={() => summary.refetch()} /></div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          {summary.isLoading ? Array.from({ length: 4 }).map((_, i) => <Sk key={i} className="h-32 rounded-xl" />) : stats.map((x, i) => (
            <div key={x.l} className={`vt-surface p-5 vt-rise ${i === 0 ? 'bg-[#1E3A24] border-[#2a4d33]' : ''}`} style={{ animationDelay: `${i * 60}ms` }}>
              <div className="vt-label">{x.l}</div>
              <div className="text-2xl md:text-3xl font-extrabold tracking-tight mt-2 tabular-nums" data-testid={`stat-${i}`}>{x.v}</div>
              <div className="text-xs text-[#7E9A88] mt-1">{x.sub}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-8 mt-12">
        <section>
          <h2 className="vt-h2 mb-4">Your events</h2>
          {all.isLoading ? <div className="space-y-3"><Sk className="h-24" /><Sk className="h-24" /></div> : all.isError ? <ErrorState onRetry={() => all.refetch()} /> : mine.length === 0 ? (
            <EmptyState icon={<CalendarPlus className="w-6 h-6" />} title="No events of your own yet" body="Create an event to start managing your own listings." action={<button className="vt-btn vt-primary" onClick={() => { setEditing(null); setOpen(true); }}>Create your first event</button>} />
          ) : (
            <div className="space-y-3">
              {mine.map((e) => {
                const sold = e.capacity - e.remaining;
                const pct = e.capacity ? (sold / e.capacity) * 100 : 0;
                return (
                  <div key={e.id} className="vt-surface p-3 flex gap-4 items-center" data-testid={`row-event-${e.id}`}>
                    <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0"><EventImage src={e.image} alt={e.title} /></div>
                    <div className="flex-1 min-w-0">
                      <Link href={`/events/${e.id}`} className="font-bold hover:text-[#22C35D] line-clamp-1">{e.title}</Link>
                      <div className="text-xs text-[#7E9A88]">{eventDate(e.startsAt)} · {e.venue}, {e.city}{e.seated ? ' · Seated' : ''}</div>
                      <div className="mt-2 h-1.5 rounded-full bg-[#0B1410] overflow-hidden"><div className="h-full bg-[#22C35D] shadow-[0_0_8px_#22C35D]" style={{ width: `${pct}%` }} /></div>
                      <div className="text-[11px] text-[#7E9A88] mt-1">{sold} of {e.capacity} booked</div>
                    </div>
                    <button className="vt-btn vt-ghost h-9 px-3" onClick={() => { setEditing(e); setOpen(true); }} data-testid={`button-edit-${e.id}`} aria-label="Edit"><Pencil className="w-4 h-4" /><span className="hidden sm:inline">Edit</span></button>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-xs text-[#5b7465] mt-4 flex items-center gap-1.5"><Lock className="w-3 h-3" />You can only edit events you created with this account.</p>
        </section>

        <section>
          <h2 className="vt-h2 mb-4">Recent orders</h2>
          {summary.isLoading ? <Sk className="h-60" /> : !s || s.recentOrders.length === 0 ? (
            <div className="vt-surface p-6 text-sm text-[#7E9A88]">No bookings on your events yet. Book one yourself from the event page to see it here.</div>
          ) : (
            <div className="vt-surface divide-y divide-[#1a2b21]">
              {s.recentOrders.map((o) => (
                <div key={o.id} className="p-4 flex items-center gap-3 text-sm" data-testid={`row-order-${o.id}`}>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{o.eventTitle}</div>
                    <div className="text-xs text-[#7E9A88]">{o.quantity} x {o.tier} · {o.status.replace('_', ' ')}</div>
                  </div>
                  <span className="font-semibold tabular-nums">{ugx(o.total)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <EventFormSheet open={open} onOpenChange={setOpen} event={editing} />
    </div>
  );
}
