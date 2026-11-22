import { Radio, RefreshCw, UserRound, UsersRound } from 'lucide-react';
import { getGetAdminPresenceQueryKey, useGetAdminPresence } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';

function OnlineCard({ label, value, icon: Icon, note }: {
  label: string;
  value: number;
  icon: typeof UsersRound;
  note: string;
}) {
  return <article className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-5" data-testid={`presence-count-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
    <div className="flex items-center justify-between gap-3">
      <span className="text-[10px] font-semibold uppercase tracking-[.11em] text-[#829889]">{label}</span>
      <Icon className="h-4 w-4 text-[#39cc6b]" />
    </div>
    <div className="mt-5 flex items-end gap-2">
      <span className="text-3xl font-bold tabular-nums text-[#e7efe9]">{value.toLocaleString('en-UG')}</span>
      <span className="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#8ee0a5]"><span className="h-1.5 w-1.5 rounded-full bg-[#39cc6b]" />online</span>
    </div>
    <p className="mt-2 text-[10px] text-[#73897a]">{note}</p>
  </article>;
}

export function AdminLiveUsers() {
  const presence = useGetAdminPresence({
    query: {
      queryKey: getGetAdminPresenceQueryKey(),
      refetchInterval: 15_000,
      refetchOnMount: 'always',
    },
  });

  if (presence.isError) {
    return <ErrorState message="Live visitor counts could not be loaded." onRetry={() => void presence.refetch()} />;
  }

  const accounts = presence.data?.accountsOnline ?? 0;
  const guests = presence.data?.guestsOnline ?? 0;
  const updatedAt = presence.data?.observedAt
    ? new Intl.DateTimeFormat('en-UG', { timeStyle: 'short' }).format(new Date(presence.data.observedAt))
    : null;

  return <section className="rounded-xl border border-[#1b2b21] bg-[#0e1912] p-4 md:p-5" aria-label="Live users and visitors" data-testid="panel-admin-live-users">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2 text-[13px] font-bold"><Radio className="h-4 w-4 text-[#39cc6b]" />Live presence</div>
        <p className="mt-1 text-[10px] text-[#73897a]">Counts refresh every 15 seconds; inactive sessions expire after 2 minutes.</p>
      </div>
      <div className="flex items-center gap-2 text-[10px] text-[#789080]">
        {updatedAt && <span>Updated {updatedAt}</span>}
        <button type="button" onClick={() => void presence.refetch()} disabled={presence.isFetching} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#294332] px-2.5 font-semibold text-[#a9bdb0] hover:text-[#e7efe9] disabled:opacity-50" data-testid="button-refresh-admin-presence">
          <RefreshCw className={`h-3.5 w-3.5 ${presence.isFetching ? 'animate-spin' : ''}`} />Refresh
        </button>
      </div>
    </div>
    {presence.isLoading || !presence.data
      ? <div className="grid gap-3 sm:grid-cols-2"><Sk className="h-[132px] rounded-xl" /><Sk className="h-[132px] rounded-xl" /></div>
      : <div className="grid gap-3 sm:grid-cols-2">
        <OnlineCard label="Accounts online" value={accounts} icon={UserRound} note="Unique signed-in accounts active in the last 2 minutes." />
        <OnlineCard label="Guests online" value={guests} icon={UsersRound} note="Anonymous browser sessions; separate tabs may count separately." />
      </div>}
    <p className="mt-3 text-[10px] text-[#65796c]">Only short-lived session identifiers and account IDs are used for these counts. Browsing history and IP addresses are not stored.</p>
  </section>;
}
