import { useState } from 'react';
import { ArrowDownToLine, Clock3 } from 'lucide-react';
import { useGetOrganizerPayouts, useRequestOrganizerPayout } from '@workspace/api-client-react';
import { PageHeader, ErrorState } from '@/components/layout';
import { errMsg, ugx, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

export default function OrganizerPayouts() {
  usePageMeta('Settlements', 'View sales and organizer payout status.');
  const summary = useGetOrganizerPayouts();
  const request = useRequestOrganizerPayout();
  const { toast } = useToast();
  const [phone, setPhone] = useState('');
  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Organizer finance" title="Settlements & payouts" sub="Payouts go to a Ugandan mobile-money number using MarzPay. They require verified live sales and a live disbursement account." />
      {summary.isError ? <div className="mt-8"><ErrorState onRetry={() => summary.refetch()} /></div> : (
        <>
          <div className="grid sm:grid-cols-2 gap-4 mt-8">
            <section className="vt-surface p-6">
              <div className="vt-label">Verified paid sales</div>
              <div className="text-3xl font-extrabold mt-2">{ugx(summary.data?.paidSales ?? 0)}</div>
              <div className="text-sm text-[#7E9A88] mt-2">UGX sales confirmed through live MarzPay payments only.</div>
            </section>
            <section className="vt-surface p-6 bg-[#1E3A24] border-[#2a4d33]">
              <div className="vt-label">Available to request</div>
              <div className="text-3xl font-extrabold mt-2">{ugx(summary.data?.available ?? 0)}</div>
              <div className="text-sm text-[#cfe0d4] mt-2">Only verified live payments count toward settlement.</div>
            </section>
          </div>

          <section className="vt-surface p-5 md:p-6 mt-5">
            <div className="flex items-center gap-2 font-bold"><ArrowDownToLine className="w-4 h-4 text-[#22C35D]" />Request a MarzPay payout</div>
            <p className="text-sm text-[#7E9A88] mt-2">{summary.data?.message ?? 'Checking MarzPay payout readiness…'}</p>
            <div className="flex flex-col sm:flex-row gap-3 mt-4">
              <input className="vt-input flex-1" type="tel" autoComplete="tel" placeholder="+256 7XX XXX XXX" value={phone} onChange={e => setPhone(e.target.value)} data-testid="input-payout-phone" />
              <button className="vt-btn vt-primary" disabled={!summary.data?.enabled || !phone.trim() || request.isPending} onClick={() => request.mutate({ data: { phone } }, {
                onSuccess: () => { void summary.refetch(); toast({ title: 'Payout request submitted' }); },
                onError: e => toast({ title: 'Payout was not sent', description: errMsg(e), variant: 'destructive' }),
              })} data-testid="button-payout-request">
                <ArrowDownToLine className="w-4 h-4" />{request.isPending ? 'Submitting…' : 'Request payout'}
              </button>
            </div>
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
