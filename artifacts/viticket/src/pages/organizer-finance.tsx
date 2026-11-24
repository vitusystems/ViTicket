import { useMemo } from 'react';
import { Link, useSearch } from 'wouter';
import { ArrowLeft, CircleDollarSign, Ticket, UserCheck } from 'lucide-react';
import { useGetOrganizerSummary } from '@workspace/api-client-react';
import { ErrorState, PageHeader, Sk } from '@/components/layout';
import { ugx, usePageMeta } from '@/lib/viticket';

export default function OrganizerFinance() {
  usePageMeta('Event finance', 'View financial totals for an event assigned to your role.');
  const search = useSearch();
  const eventId = useMemo(() => new URLSearchParams(search).get('eventId') ?? '', [search]);
  const summary = useGetOrganizerSummary({ eventId }, { query: { enabled: !!eventId } });
  const event = summary.data?.events[0];
  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Event finance" title={event?.title ?? 'Event finances'} sub="Event totals only. Buyer names and payment details are not included in this finance view."
        action={<Link className="vt-btn vt-ghost" href="/account"><ArrowLeft className="w-4 h-4" />Account</Link>} />
      {!eventId ? <div className="vt-surface p-6 mt-8 text-sm text-[#7E9A88]">Open this page from your event team assignment.</div>
        : summary.isLoading ? <div className="grid md:grid-cols-3 gap-4 mt-8">{[1, 2, 3].map(i => <Sk key={i} className="h-32" />)}</div>
        : summary.isError ? <div className="mt-8"><ErrorState onRetry={() => summary.refetch()} /></div>
        : !summary.data ? <div className="vt-surface p-6 mt-8 text-sm text-[#7E9A88]">No finance data is available for this assignment.</div>
        : !event ? <div className="vt-surface p-6 mt-8 text-sm text-[#7E9A88]">This event is no longer available to your finance role.</div>
        : <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mt-8">
          <div className="vt-surface p-6"><CircleDollarSign className="w-5 h-5 text-[#9bb7a5]" /><div className="vt-label mt-4">Gross ticket sales</div><div className="text-2xl font-extrabold mt-2">{ugx(summary.data.grossSales)}</div><div className="text-xs text-[#7E9A88] mt-2">Confirmed buyer payments.</div></div>
          <div className="vt-surface p-6"><CircleDollarSign className="w-5 h-5 text-[#9bb7a5]" /><div className="vt-label mt-4">ViTicket service fees</div><div className="text-2xl font-extrabold mt-2">{ugx(summary.data.serviceFees)}</div><div className="text-xs text-[#7E9A88] mt-2">Actual fees retained across confirmed sales.</div></div>
          <div className="vt-surface p-6 bg-[#1E3A24] border-[#2a4d33]"><CircleDollarSign className="w-5 h-5 text-[#22C35D]" /><div className="vt-label mt-4">Organizer share</div><div className="text-2xl font-extrabold mt-2">{ugx(summary.data.revenue)}</div><div className="text-xs text-[#cfe0d4] mt-2">Net share after each sale’s fee.</div></div>
          <div className="vt-surface p-6 border-amber-300/20"><CircleDollarSign className="w-5 h-5 text-amber-300" /><div className="vt-label mt-4">Held for attendance or return</div><div className="text-2xl font-extrabold mt-2">{ugx(summary.data.heldAmount)}</div><div className="text-xs text-[#7E9A88] mt-2">Excluded from organizer transfers.</div></div>
          <div className="vt-surface p-6"><Ticket className="w-5 h-5 text-[#9bb7a5]" /><div className="vt-label mt-4">Tickets</div><div className="text-3xl font-extrabold mt-2">{summary.data.ticketCount.toLocaleString()}</div><div className="text-xs text-[#7E9A88] mt-2">For this event.</div></div>
          <div className="vt-surface p-6"><UserCheck className="w-5 h-5 text-[#9bb7a5]" /><div className="vt-label mt-4">Checked in</div><div className="text-3xl font-extrabold mt-2">{summary.data.checkedInCount.toLocaleString()}</div><div className="text-xs text-[#7E9A88] mt-2">Door totals for this event.</div></div>
        </div>}
    </div>
  );
}
