import { useState } from 'react';
import { Clock3, WalletCards } from 'lucide-react';
import {
  getGetOrganizerPayoutsQueryKey,
  useGetOrganizerPayouts,
  useRequestOrganizerPayout,
} from '@workspace/api-client-react';
import { PageHeader, ErrorState } from '@/components/layout';
import { ugx, usePageMeta, errMsg } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

const MINIMUM_WITHDRAWAL = 5000;

export default function OrganizerPayouts() {
  usePageMeta('Settlements', 'View sales, available proceeds and organizer withdrawals.');
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [withdrawError, setWithdrawError] = useState('');
  const summary = useGetOrganizerPayouts({
    query: {
      queryKey: getGetOrganizerPayoutsQueryKey(),
      refetchInterval: 15_000,
      refetchOnWindowFocus: true,
    },
  });
  const requestPayout = useRequestOrganizerPayout();
  const data = summary.data;
  const canWithdraw = Boolean(
    data?.manualWithdrawalEnabled &&
    data.available >= MINIMUM_WITHDRAWAL &&
    !requestPayout.isPending,
  );

  const submitWithdrawal = async () => {
    setWithdrawError('');
    try {
      const payout = await requestPayout.mutateAsync({ data: { confirmation: 'WITHDRAW' } });
      setConfirming(false);
      await summary.refetch();
      toast({
        title: 'Withdrawal requested',
        description: `${ugx(payout.amount)} is reserved for mobile-money transfer to ${data?.destinationPhone ?? 'your verified number'}.`,
      });
    } catch (error) {
      setWithdrawError(errMsg(error, 'The withdrawal could not be requested. Your eligible balance was not removed.'));
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader
        eyebrow="Organizer finance"
        title="Settlements & payouts"
        sub="Manual withdrawals and automatic transfers use the same verified activation-fee number and never share ticket proceeds twice."
      />
      {summary.isError ? <div className="mt-8"><ErrorState onRetry={() => summary.refetch()} /></div> : (
        <>
          <div className="grid gap-4 mt-8 sm:grid-cols-2 lg:grid-cols-3">
            <section className="vt-surface p-6">
              <div className="vt-label">Gross ticket sales</div>
              <div className="mt-2 text-3xl font-extrabold" data-testid="text-payout-gross-sales">{ugx(data?.paidSales ?? 0)}</div>
              <div className="mt-2 text-sm text-[#7E9A88]">Buyer payments verified after mobile-money confirmation.</div>
            </section>
            <section className="vt-surface p-6 bg-[#1E3A24] border-[#2a4d33]">
              <div className="vt-label">Available to withdraw</div>
              <div className="mt-2 text-3xl font-extrabold" data-testid="text-payout-available">{ugx(data?.available ?? 0)}</div>
              <div className="mt-2 text-sm text-[#cfe0d4]">After service fees. A minimum eligible balance of UGX 5,000 applies.</div>
            </section>
            <section className="vt-surface p-6 border-amber-300/20">
              <div className="vt-label">Held for attendance or return</div>
              <div className="mt-2 text-3xl font-extrabold" data-testid="text-payout-held">{ugx(data?.heldAmount ?? 0)}</div>
              <div className="mt-2 text-sm text-[#7E9A88]">Held ticket proceeds cannot be withdrawn while attendance or a buyer return is unresolved.</div>
            </section>
          </div>

          <section className="vt-surface mt-5 p-5 md:p-6" data-testid="panel-payout-destination">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="vt-label">Verified payout destination</div>
                <div className="mt-2 text-lg font-bold" data-testid="text-payout-destination">
                  {data?.destinationPhone ?? 'No approved activation-fee number on file'}
                </div>
                <p className="mt-1 text-sm text-[#7E9A88]">{data?.message ?? 'Checking your payout account…'}</p>
              </div>
              <div className="flex items-center gap-2 rounded-md border border-[#1f3527] bg-[#111d17] px-3 py-2 text-sm" data-testid="status-automatic-payouts">
                <span className={`h-2 w-2 rounded-full ${data?.enabled ? 'bg-[#22C35D]' : 'bg-amber-400'}`} />
                Automatic payouts {data?.enabled ? 'available' : 'unavailable'}
              </div>
            </div>
          </section>

          <section className="vt-surface mt-5 p-5 md:p-6" data-testid="panel-manual-withdrawal">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#1e3a24] text-[#22C35D]"><WalletCards className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="vt-label">Manual withdrawal</div>
                <h2 className="mt-1 text-lg font-bold">Withdraw your eligible balance</h2>
                <p className="mt-1 text-sm text-[#7E9A88]">
                  This requests the full available balance. Any transfer in progress stays reserved until its final status is confirmed.
                </p>
                {!confirming ? (
                  <button
                    type="button"
                    className="vt-btn vt-primary mt-4"
                    disabled={!canWithdraw}
                    onClick={() => { setWithdrawError(''); setConfirming(true); }}
                    data-testid="button-start-organizer-withdrawal"
                  >
                    Withdraw {ugx(data?.available ?? 0)}
                  </button>
                ) : (
                  <div className="mt-4 rounded-lg border border-[#31523b] bg-[#0d1912] p-4">
                    <p className="text-sm">Request <strong>{ugx(data?.available ?? 0)}</strong> to <strong>{data?.destinationPhone ?? 'your verified mobile-money number'}</strong>?</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className="vt-btn vt-primary" disabled={!canWithdraw} onClick={() => void submitWithdrawal()} data-testid="button-confirm-organizer-withdrawal">
                        {requestPayout.isPending ? 'Requesting…' : 'Confirm withdrawal'}
                      </button>
                      <button type="button" className="vt-btn vt-ghost" disabled={requestPayout.isPending} onClick={() => setConfirming(false)} data-testid="button-cancel-organizer-withdrawal">Cancel</button>
                    </div>
                  </div>
                )}
                {!data?.manualWithdrawalEnabled && <p className="mt-3 text-xs text-amber-200">Withdrawals are unavailable until your payout account is configured and approved.</p>}
                {data?.manualWithdrawalEnabled && (data.available < MINIMUM_WITHDRAWAL) && <p className="mt-3 text-xs text-[#7E9A88]">Manual withdrawals open when at least UGX 5,000 is available. Smaller balances carry forward to automatic payouts.</p>}
                {withdrawError && <p className="mt-3 text-sm text-[#f0a89c]" role="alert">{withdrawError}</p>}
              </div>
            </div>
          </section>

          <section className="mt-10 mb-12">
            <h2 className="vt-h2 mb-4">Withdrawal history</h2>
            {!data?.requests.length ? (
              <div className="vt-surface p-6 text-sm text-[#7E9A88]">Manual and automatic transfers will appear here.</div>
            ) : (
              <div className="vt-surface divide-y divide-[#16241c]">
                {data.requests.map(item => (
                  <div key={item.id} className="flex items-center gap-3 p-4" data-testid={`row-payout-${item.id}`}>
                    <Clock3 className="h-4 w-4 text-[#7E9A88]" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{ugx(item.amount)}</div>
                      <div className="mt-0.5 text-xs text-[#7E9A88]">
                        {item.mode === 'manual' ? 'Manual withdrawal' : 'Automatic payout'} · {new Date(item.createdAt).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Kampala' })}
                      </div>
                    </div>
                    <span className="text-xs uppercase tracking-wider text-[#9bb7a5]" data-testid={`status-payout-${item.id}`}>{item.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
