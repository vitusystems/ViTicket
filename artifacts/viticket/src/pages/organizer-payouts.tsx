import { Clock3, WalletCards } from 'lucide-react';
import { useGetOrganizerPayouts } from '@workspace/api-client-react';
import { PageHeader, ErrorState } from '@/components/layout';
import { ugx, usePageMeta } from '@/lib/viticket';

export default function OrganizerPayouts() {
  usePageMeta('Settlements', 'View sales and organizer payout status.');
  const summary = useGetOrganizerPayouts();
  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Organizer finance" title="Settlements & payouts" sub="Each verified sale uses the ViTicket service-fee rate shown at checkout. Your remaining share is transferred to your verified mobile-money account once the accrued balance reaches UGX 5,000." />
      {summary.isError ? <div className="mt-8"><ErrorState onRetry={() => summary.refetch()} /></div> : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-8">
            <section className="vt-surface p-6">
              <div className="vt-label">Gross ticket sales</div>
              <div className="text-3xl font-extrabold mt-2">{ugx(summary.data?.paidSales ?? 0)}</div>
              <div className="text-sm text-[#7E9A88] mt-2">Buyer payments verified after mobile-money confirmation.</div>
            </section>
            <section className="vt-surface p-6 bg-[#1E3A24] border-[#2a4d33]">
              <div className="vt-label">Organizer share not transferred</div>
              <div className="text-3xl font-extrabold mt-2">{ugx(summary.data?.available ?? 0)}</div>
              <div className="text-sm text-[#cfe0d4] mt-2">After applicable service fees. Balances below UGX 5,000 carry forward.</div>
            </section>
            <section className="vt-surface p-6 border-amber-300/20">
              <div className="vt-label">Held for attendance or return</div>
              <div className="text-3xl font-extrabold mt-2">{ugx(summary.data?.heldAmount ?? 0)}</div>
              <div className="text-sm text-[#7E9A88] mt-2">Not available for organizer transfer while ticket holders may still attend or receive a return.</div>
            </section>
          </div>

          <section className="vt-surface p-5 md:p-6 mt-5" role="status" data-testid="payout-readiness">
            <div className="flex items-center gap-2 font-bold"><WalletCards className="w-4 h-4 text-[#22C35D]" />Automatic mobile-money transfers</div>
            <p className="text-sm text-[#7E9A88] mt-2">{summary.data?.message ?? 'Checking payout readiness…'}</p>
          </section>

          <section className="mt-10">
            <h2 className="vt-h2 mb-4">Payout history</h2>
            {!summary.data?.requests.length ? <div className="vt-surface p-6 text-sm text-[#7E9A88]">No payout records yet.</div> : (
              <div className="vt-surface divide-y divide-[#16241c]">
                {summary.data.requests.map(item => <div key={item.id} className="p-4 flex items-center gap-3">
                  <Clock3 className="w-4 h-4 text-[#7E9A88]" />
                  <div className="flex-1"><div className="font-semibold">{ugx(item.amount)}</div><div className="text-xs text-[#7E9A88]">{new Date(item.createdAt).toLocaleString()}</div></div>
                  <span className="text-xs uppercase tracking-wider text-[#9bb7a5]">{item.status}</span>
                </div>)}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
