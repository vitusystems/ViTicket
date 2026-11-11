import { useEffect, useMemo, useState } from 'react';
import { Search, Download, Users, CheckCircle2 } from 'lucide-react';
import { useListAttendees, getListAttendeesQueryKey, useListEvents } from '@workspace/api-client-react';
import { EmptyState, ErrorState, PageHeader, Sk } from '@/components/layout';
import { usePageMeta } from '@/lib/viticket';
import { useAccountState } from '@/lib/auth';
import { useSearch } from 'wouter';

export default function Attendees() {
  usePageMeta('Guest list', 'Search and export attendees.');
  const { account } = useAccountState();
  const events = useListEvents();
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const search = useSearch();
  const initialEventId = new URLSearchParams(search).get('eventId') ?? '';
  const [eventId, setEventId] = useState(initialEventId);
  useEffect(() => { setEventId(initialEventId); }, [initialEventId]);
  useEffect(() => { const t = setTimeout(() => setDeb(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const params = useMemo(() => ({ ...(deb ? { search: deb } : {}), ...(eventId ? { eventId } : {}) }), [deb, eventId]);
  const list = useListAttendees(params, { query: { queryKey: getListAttendeesQueryKey(params), refetchInterval: 10000, placeholderData: (p) => p } });
  const rows = list.data ?? [];
  const eventOptions = (events.data ?? []).filter(e => account.data?.role === 'organizer'
    ? e.isOwned
    : account.data?.teamAssignments.some(t => t.role === 'event_manager' && t.eventId === e.id));
  useEffect(() => {
    if (account.data && account.data.role !== 'organizer' && !eventId && eventOptions[0]) setEventId(eventOptions[0].id);
  }, [account.data, eventId, eventOptions]);

  const exportCsv = () => {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Name', 'Email', 'Event', 'Date', 'Tier', 'Seat', 'Code', 'Status', 'Checked in'];
    const body = rows.map((t) => [t.attendeeName, t.attendeeEmail, t.eventTitle, t.eventDate, t.tier, t.seat, t.code, t.status, t.checkedIn ? 'yes' : 'no'].map(esc).join(','));
    const blob = new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `viticket-guest-list-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const checked = rows.filter((r) => r.checkedIn).length;

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Event team" title="Guest list" sub="Ticket holders for the event assigned to your role. Refreshes every few seconds."
        action={<button className="vt-btn vt-ghost" onClick={exportCsv} disabled={!rows.length} data-testid="button-export-csv"><Download className="w-4 h-4" />Export CSV</button>} />

      <div className="flex flex-col sm:flex-row gap-3 mt-8">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7E9A88]" />
          <input className="vt-input pl-10" placeholder="Name, email or ticket code" value={q} onChange={(e) => setQ(e.target.value)} data-testid="input-attendee-search" />
        </div>
        <select className="vt-input sm:w-72" value={eventId} onChange={(e) => setEventId(e.target.value)} data-testid="select-attendee-event">
          {account.data?.role === 'organizer' && <option value="">All your events</option>}
          {eventOptions.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
      </div>

      {!list.isLoading && rows.length > 0 && (
        <div className="mt-4 text-sm text-[#7E9A88]"><span className="text-[#E7EFE9] font-semibold">{rows.length}</span> guests · <span className="text-[#22C35D] font-semibold">{checked}</span> through the door</div>
      )}

      <div className="mt-4">
        {list.isLoading ? <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Sk key={i} className="h-14" />)}</div>
          : list.isError ? <ErrorState onRetry={() => list.refetch()} />
          : rows.length === 0 ? <EmptyState icon={<Users className="w-6 h-6" />} title={deb || eventId ? 'No one matches' : 'The list is empty'} body={deb || eventId ? 'Try another name, email or code.' : 'Once tickets are booked on your events, guests show up here.'} />
          : (
            <div className="vt-surface overflow-hidden">
              <div className="hidden md:grid grid-cols-[1.4fr_1.6fr_1fr_.8fr_1fr] gap-4 px-5 py-3 text-[11px] uppercase tracking-widest text-[#7E9A88] border-b border-[#1a2b21]">
                <span>Guest</span><span>Event</span><span>Ticket</span><span>Code</span><span>Door</span>
              </div>
              <div className="divide-y divide-[#16241c]">
                {rows.map((t) => (
                  <div key={t.id} className="grid grid-cols-2 md:grid-cols-[1.4fr_1.6fr_1fr_.8fr_1fr] gap-x-4 gap-y-1 px-5 py-3.5 text-sm hover:bg-[#13221a] transition-colors" data-testid={`row-attendee-${t.id}`}>
                    <div className="min-w-0"><div className="font-semibold truncate">{t.attendeeName}</div><div className="text-xs text-[#7E9A88] truncate">{t.attendeeEmail}</div></div>
                    <div className="min-w-0 text-[#B9CCBF] truncate md:self-center">{t.eventTitle}</div>
                    <div className="text-[#B9CCBF] md:self-center">{t.tier}{t.seat ? ` · ${t.seat}` : ''}</div>
                    <div className="font-mono text-xs text-[#9bd8ad] md:self-center">{t.code}</div>
                    <div className="md:self-center col-span-2 md:col-span-1">
                      {t.checkedIn ? <span className="inline-flex items-center gap-1 text-[#22C35D] font-semibold text-xs"><CheckCircle2 className="w-3.5 h-3.5" />In</span>
                        : t.status === 'refund_requested' ? <span className="text-xs text-[#f0b27a]">Refund requested</span>
                        : <span className="text-xs text-[#7E9A88]">Expected</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
      </div>
    </div>
  );
}
