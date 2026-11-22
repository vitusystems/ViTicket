import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, RefreshCw, Search, Users } from 'lucide-react';
import { getListAdminUsersQueryKey, useListAdminUsers } from '@workspace/api-client-react';
import type { AdminUser } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const PAGE_SIZE = 25;
const dateTime = new Intl.DateTimeFormat('en-UG', {
  dateStyle: 'medium',
  timeZone: 'Africa/Kampala',
});
const number = new Intl.NumberFormat('en-UG');
const relativeTime = new Intl.RelativeTimeFormat('en-UG', { numeric: 'auto' });

function lastActiveLabel(value: string | null) {
  if (!value) return 'Never signed in';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Unknown';
  const minutes = Math.floor((date.getTime() - Date.now()) / 60_000);
  const age = Math.abs(minutes);
  if (age < 1) return 'Just now';
  if (age < 60) return relativeTime.format(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (Math.abs(hours) < 24) return relativeTime.format(hours, 'hour');
  const days = Math.floor(hours / 24);
  if (Math.abs(days) < 30) return relativeTime.format(days, 'day');
  return dateTime.format(date);
}

function organizerStatusLabel(status: string | null, feeStatus: string | null) {
  if (!status) return 'No application';
  if (status === 'pending_payment' && feeStatus === 'pending') return 'Fee pending';
  if (status === 'pending_review') return 'In review';
  return status.replaceAll('_', ' ');
}

function statusTone(value: string | null) {
  if (value === 'approved') return 'border-[#2b6840] bg-[#173322] text-[#8ee0a5]';
  if (value === 'rejected') return 'border-[#5a3731] bg-[#2b1c19] text-[#e5a79d]';
  if (value) return 'border-[#5b5130] bg-[#2a2718] text-[#e4d58d]';
  return 'border-[#24372b] bg-[#111d16] text-[#829889]';
}

function UserDetails({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  return (
    <Dialog open={!!user} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto border-[#213528] bg-[#111D17] sm:rounded-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">{user?.name ?? 'User details'}</DialogTitle>
          <DialogDescription className="text-[#7E9A88]">ViTicket account and ticket activity. Identity documents are not shown here.</DialogDescription>
        </DialogHeader>
        {user && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Detail label="Email" value={user.email ?? 'No email address'} />
            <Detail label="Phone" value={user.phone ?? 'No phone number'} />
            <Detail label="Role" value={user.role.replaceAll('_', ' ')} />
            <Detail label="Organizer application" value={organizerStatusLabel(user.organizerStatus, user.organizerFeeStatus)} />
            <Detail label="Organizer activation fee" value={user.organizerFeeStatus ?? 'Not applicable'} />
            <Detail label="Paid tickets" value={number.format(user.paidTickets)} />
            <Detail label="Paid orders" value={number.format(user.paidOrders)} />
            <Detail label="Joined" value={dateTime.format(new Date(user.createdAt))} />
            <Detail label="Last active" value={lastActiveLabel(user.lastActiveAt)} />
            <Detail label="Account ID" value={user.id} mono />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-md border border-[#203126] bg-[#0e1812] p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#718679]">{label}</div>
      <div className={`mt-1 break-words text-sm text-[#dce8df] ${mono ? 'font-mono text-xs' : ''}`}>{value}</div>
    </div>
  );
}

export function AdminUsers() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const params = { q: query || undefined, limit: PAGE_SIZE, offset };
  const users = useListAdminUsers(params, {
    query: {
      enabled: true,
      queryKey: getListAdminUsersQueryKey(params),
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  });
  const total = users.data?.total ?? 0;
  const countLabel = `${number.format(total)} ${total === 1 ? 'user' : 'users'}`;

  return (
    <div className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5" data-testid="panel-admin-users">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <Users className="h-4 w-4 text-[#39cc6b]" />
            <h3>Platform users</h3>
          </div>
          <p className="mt-1 text-xs text-[#7e9787]">{countLabel} · access is managed through sign-in</p>
        </div>
        <button type="button" onClick={() => void users.refetch()} disabled={users.isFetching} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-xs text-[#a6b8ac] hover:text-[#e7efe9] disabled:opacity-50" data-testid="button-refresh-admin-users">
          <RefreshCw className={`h-3.5 w-3.5 ${users.isFetching ? 'animate-spin' : ''}`} />Refresh
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="relative block w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718679]" />
          <input
            type="search"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email, phone, or user ID"
            aria-label="Search users by name, email, phone, or user ID"
            className="vt-input pl-9"
            data-testid="input-search-admin-users"
          />
        </label>
        <span className="text-xs text-[#718679]">{total ? `Showing ${number.format(Math.min(offset + 1, total))}–${number.format(Math.min(offset + PAGE_SIZE, total))} of ${number.format(total)} users` : 'No users found'}</span>
      </div>

      {users.isError ? (
        <div className="mt-4"><ErrorState message="The user directory could not be loaded." onRetry={() => void users.refetch()} /></div>
      ) : users.isLoading ? (
        <div className="mt-4 space-y-2" aria-label="Loading users">{Array.from({ length: 5 }, (_, index) => <Sk key={index} className="h-12" />)}</div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1b2b21] text-[10px] font-semibold uppercase tracking-wide text-[#718679]">
                  <th scope="col" className="px-3 py-2.5">Contact</th>
                  <th scope="col" className="px-3 py-2.5">Role / organizer</th>
                  <th scope="col" className="px-3 py-2.5">Paid tickets</th>
                  <th scope="col" className="px-3 py-2.5">Paid orders</th>
                  <th scope="col" className="px-3 py-2.5">Last active</th>
                  <th scope="col" className="px-3 py-2.5">Joined</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.data?.users.map((user) => (
                  <tr key={user.id} className="border-b border-[#17251d] last:border-0" data-testid={`row-admin-user-${user.id}`}>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-[#dce8df]">{user.name}</div>
                      <div className="mt-0.5 text-xs text-[#829889]">{user.email ?? 'No email address'}</div>
                      {user.phone && <div className="mt-0.5 text-xs text-[#718679]">{user.phone}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="capitalize text-[#b9ccbf]">{user.role.replaceAll('_', ' ')}</div>
                      <span className={`mt-1 inline-flex rounded border px-1.5 py-0.5 text-[10px] capitalize ${statusTone(user.organizerStatus)}`} title={`Organizer application: ${organizerStatusLabel(user.organizerStatus, user.organizerFeeStatus)}`}>
                        {organizerStatusLabel(user.organizerStatus, user.organizerFeeStatus)}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums text-[#dce8df]">{number.format(user.paidTickets)}</td>
                    <td className="px-3 py-3 tabular-nums text-[#b9ccbf]">{number.format(user.paidOrders)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-[#829889]">{lastActiveLabel(user.lastActiveAt)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-[#829889]">{dateTime.format(new Date(user.createdAt))}</td>
                    <td className="px-3 py-3 text-right">
                      <button type="button" onClick={() => setSelected(user)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-xs text-[#a6b8ac] hover:border-[#386447] hover:text-[#e7efe9]" aria-label={`View ${user.name}`} data-testid={`button-view-admin-user-${user.id}`}>
                        <Eye className="h-3.5 w-3.5" />View
                      </button>
                    </td>
                  </tr>
                ))}
                {!users.data?.users.length && (
                  <tr><td colSpan={7} className="px-3 py-10 text-center text-sm text-[#829889]">No accounts match this search.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1b2b21] pt-3 text-xs text-[#829889]">
            <span>{total ? `Showing ${number.format(offset + 1)}–${number.format(Math.min(offset + PAGE_SIZE, total))} of ${number.format(total)}` : 'No users'}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))} disabled={offset === 0 || users.isFetching} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#24372b] px-2.5 disabled:opacity-40" data-testid="button-admin-users-previous"><ChevronLeft className="h-3.5 w-3.5" />Previous</button>
              <button type="button" onClick={() => setOffset((value) => value + PAGE_SIZE)} disabled={offset + PAGE_SIZE >= total || users.isFetching} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#24372b] px-2.5 disabled:opacity-40" data-testid="button-admin-users-next">Next<ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </>
      )}
      <UserDetails user={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
