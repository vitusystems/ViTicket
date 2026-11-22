import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, Users } from 'lucide-react';
import { getListAdminUsersQueryKey, useListAdminUsers } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';

const PAGE_SIZE = 25;
const dateTime = new Intl.DateTimeFormat('en-UG', {
  dateStyle: 'medium',
  timeZone: 'Africa/Kampala',
});
const number = new Intl.NumberFormat('en-UG');

export function AdminUsers() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const users = useListAdminUsers(
    { q: query || undefined, limit: PAGE_SIZE, offset },
    {
      query: {
        enabled: true,
        queryKey: getListAdminUsersQueryKey({ q: query || undefined, limit: PAGE_SIZE, offset }),
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
      },
    },
  );
  const total = users.data?.total ?? 0;
  const countLabel = `${number.format(total)} ${total === 1 ? 'account' : 'accounts'}`;

  return (
    <div className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5" data-testid="panel-admin-users">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <Users className="h-4 w-4 text-[#39cc6b]" />
            <h3>Platform users</h3>
          </div>
          <p className="mt-1 text-xs text-[#7e9787]">{countLabel} · account access is managed through sign-in.</p>
        </div>
        <button type="button" onClick={() => void users.refetch()} disabled={users.isFetching} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-xs text-[#a6b8ac] hover:text-[#e7efe9] disabled:opacity-50" data-testid="button-refresh-admin-users">
          <RefreshCw className={`h-3.5 w-3.5 ${users.isFetching ? 'animate-spin' : ''}`} />Refresh
        </button>
      </div>

      <label className="relative mt-4 block max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718679]" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name or email"
          aria-label="Search users by name or email"
          className="vt-input pl-9"
          data-testid="input-search-admin-users"
        />
      </label>

      {users.isError ? (
        <div className="mt-4"><ErrorState message="The user directory could not be loaded." onRetry={() => void users.refetch()} /></div>
      ) : users.isLoading ? (
        <div className="mt-4 space-y-2" aria-label="Loading users">{Array.from({ length: 5 }, (_, index) => <Sk key={index} className="h-12" />)}</div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1b2b21] text-[10px] font-semibold uppercase tracking-wide text-[#718679]">
                  <th scope="col" className="px-3 py-2.5">User</th>
                  <th scope="col" className="px-3 py-2.5">Role</th>
                  <th scope="col" className="px-3 py-2.5">Joined</th>
                  <th scope="col" className="px-3 py-2.5">Account ID</th>
                </tr>
              </thead>
              <tbody>
                {users.data?.users.map((user) => (
                  <tr key={user.id} className="border-b border-[#17251d] last:border-0" data-testid={`row-admin-user-${user.id}`}>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-[#dce8df]">{user.name}</div>
                      <div className="mt-0.5 text-xs text-[#829889]">{user.email ?? 'No email address'}</div>
                    </td>
                    <td className="px-3 py-3 capitalize text-[#b9ccbf]">{user.role.replaceAll('_', ' ')}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-[#829889]">{dateTime.format(new Date(user.createdAt))}</td>
                    <td className="px-3 py-3 font-mono text-[10px] text-[#718679]">{user.id}</td>
                  </tr>
                ))}
                {!users.data?.users.length && (
                  <tr><td colSpan={4} className="px-3 py-10 text-center text-sm text-[#829889]">No accounts match this search.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1b2b21] pt-3 text-xs text-[#829889]">
            <span>{total ? `Showing ${offset + 1}–${Math.min(offset + PAGE_SIZE, total)} of ${number.format(total)}` : 'No users'}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))} disabled={offset === 0 || users.isFetching} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#24372b] px-2.5 disabled:opacity-40" data-testid="button-admin-users-previous"><ChevronLeft className="h-3.5 w-3.5" />Previous</button>
              <button type="button" onClick={() => setOffset((value) => value + PAGE_SIZE)} disabled={offset + PAGE_SIZE >= total || users.isFetching} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#24372b] px-2.5 disabled:opacity-40" data-testid="button-admin-users-next">Next<ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
