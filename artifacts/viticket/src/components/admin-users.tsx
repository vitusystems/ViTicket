import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, Eye, RefreshCw, Search, SlidersHorizontal, Trash2, UserPlus, Users } from 'lucide-react';
import {
  getGetAdminOverviewQueryKey,
  getListAdminOrganizerApplicationsQueryKey,
  getListAdminAccountDeletionRequestsQueryKey,
  getListAdminUsersQueryKey,
  useAssignAdminOrganizer,
  useAdjustAdminOrganizerActivationFee,
  useAdjustAdminOrganizerServiceFee,
  useCompleteAdminAccountDeletionRequest,
  useListAdminAccountDeletionRequests,
  useListAdminUsers,
} from '@workspace/api-client-react';
import type { AdminAccountDeletionRequest, AdminUser } from '@workspace/api-client-react';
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

function organizerStatusLabel(status: string | null, feeStatus: string | null, role?: string) {
  if (!status) return role === 'organizer' ? 'Admin activated' : 'No application';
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
            <Detail label="Organizer application" value={organizerStatusLabel(user.organizerStatus, user.organizerFeeStatus, user.role)} />
            {user.role === 'organizer' && <Detail label="Ticket service fee" value={`${user.serviceFeePercent}%${user.serviceFeePercent === 0 ? ' · waived' : ''}`} />}
            <Detail
              label="Organizer activation fee"
              value={user.organizerFeeAmount === null
                ? 'Not applicable'
                : `UGX ${number.format(user.organizerFeeAmount)} · ${user.organizerFeeStatus ?? 'unknown'}`}
            />
            {user.hasActiveFeePayment && <Detail label="Fee payment" value="Payment already started; amount is locked" />}
            <Detail label="Paid tickets" value={number.format(user.paidTickets)} />
            <Detail label="Paid orders" value={number.format(user.paidOrders)} />
            <Detail label="Joined" value={dateTime.format(new Date(user.createdAt))} />
            <Detail label="Last active" value={lastActiveLabel(user.lastActiveAt)} />
            <Detail label="Account ID" value={user.id} mono />
          </div>
        )}
        {user?.feeAdjustments.length ? (
          <section className="mt-5 border-t border-[#203126] pt-4">
            <h3 className="text-sm font-semibold text-[#dce8df]">Activation fee history</h3>
            <ul className="mt-2 space-y-2">
              {user.feeAdjustments.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9ab1a0]">
                  <span>UGX {number.format(entry.previousAmount)} → {entry.newAmount === 0 ? 'Waived' : `UGX ${number.format(entry.newAmount)}`}</span>
                  <span>{dateTime.format(new Date(entry.adjustedAt))} · admin {entry.adjustedBy}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {user?.serviceFeeAdjustments.length ? (
          <section className="mt-5 border-t border-[#203126] pt-4">
            <h3 className="text-sm font-semibold text-[#dce8df]">Ticket service-fee history</h3>
            <ul className="mt-2 space-y-2">
              {user.serviceFeeAdjustments.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9ab1a0]">
                  <span>{entry.previousPercent}% → {entry.newPercent === 0 ? 'Waived (0%)' : `${entry.newPercent}%`}</span>
                  <span>{dateTime.format(new Date(entry.adjustedAt))} · admin {entry.adjustedBy}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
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
  const queryClient = useQueryClient();
  const assignOrganizer = useAssignAdminOrganizer();
  const adjustActivationFee = useAdjustAdminOrganizerActivationFee();
  const adjustServiceFee = useAdjustAdminOrganizerServiceFee();
  const completeDeletionRequest = useCompleteAdminAccountDeletionRequest();
  const deletionRequests = useListAdminAccountDeletionRequests({
    query: { staleTime: 30_000, refetchOnWindowFocus: true },
  });
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [organizerUser, setOrganizerUser] = useState<AdminUser | null>(null);
  const [assignmentError, setAssignmentError] = useState('');
  const [assignmentMessage, setAssignmentMessage] = useState('');
  const [feeUser, setFeeUser] = useState<AdminUser | null>(null);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeError, setFeeError] = useState('');
  const [serviceFeeUser, setServiceFeeUser] = useState<AdminUser | null>(null);
  const [serviceFeeInput, setServiceFeeInput] = useState('');
  const [serviceFeeError, setServiceFeeError] = useState('');
  const [deletionTarget, setDeletionTarget] = useState<AdminAccountDeletionRequest | null>(null);
  const [deletionConfirmation, setDeletionConfirmation] = useState('');
  const [deletionError, setDeletionError] = useState('');
  const [deletionMessage, setDeletionMessage] = useState('');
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
  const currentFee = feeUser?.organizerFeeAmount ?? 0;
  const requestedFee = feeAmount === '' ? Number.NaN : Number(feeAmount);
  const feeIsValid = Number.isInteger(requestedFee) &&
    (requestedFee === 0 || requestedFee >= 500) && requestedFee < currentFee;
  const requestedServiceFee = serviceFeeInput === '' ? Number.NaN : Number(serviceFeeInput);
  const serviceFeeIsValid = Number.isFinite(requestedServiceFee) &&
    requestedServiceFee >= 0 && requestedServiceFee <= 6 &&
    Math.abs(requestedServiceFee * 100 - Math.round(requestedServiceFee * 100)) <= 1e-8 &&
    requestedServiceFee !== serviceFeeUser?.serviceFeePercent;

  const openFeeEditor = (user: AdminUser) => {
    setFeeUser(user);
    setFeeAmount('');
    setFeeError('');
  };

  const saveFee = async () => {
    if (!feeUser || !feeIsValid) return;
    setFeeError('');
    try {
      await adjustActivationFee.mutateAsync({ userId: feeUser.id, data: { amount: requestedFee } });
      setFeeUser(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListAdminUsersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListAdminOrganizerApplicationsQueryKey() }),
      ]);
    } catch (error) {
      setFeeError(error instanceof Error ? error.message : 'The fee could not be changed. Try again.');
    }
  };

  const openServiceFeeEditor = (user: AdminUser) => {
    setServiceFeeUser(user);
    setServiceFeeInput(String(user.serviceFeePercent));
    setServiceFeeError('');
  };

  const saveServiceFee = async () => {
    if (!serviceFeeUser || !serviceFeeIsValid) return;
    setServiceFeeError('');
    try {
      await adjustServiceFee.mutateAsync({
        userId: serviceFeeUser.id,
        data: { serviceFeePercent: requestedServiceFee },
      });
      if (selected?.id === serviceFeeUser.id) setSelected(null);
      setServiceFeeUser(null);
      await queryClient.invalidateQueries();
    } catch (error) {
      setServiceFeeError(error instanceof Error ? error.message : 'The ticket service fee could not be changed. Try again.');
    }
  };

  const confirmAccountDeletion = async () => {
    if (!deletionTarget || deletionConfirmation !== 'DELETE') return;
    setDeletionError('');
    try {
      await completeDeletionRequest.mutateAsync({
        requestId: deletionTarget.id,
        data: { confirmation: 'DELETE' },
      });
      setDeletionMessage(`Account ${deletionTarget.name || deletionTarget.userId} and its Viticket data were permanently deleted.`);
      setDeletionTarget(null);
      setDeletionConfirmation('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListAdminAccountDeletionRequestsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListAdminUsersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() }),
      ]);
    } catch (error) {
      setDeletionError(error instanceof Error ? error.message : 'The account could not be deleted. Resolve any pending money first.');
    }
  };

  const confirmOrganizerAssignment = async () => {
    if (!organizerUser) return;
    setAssignmentError('');
    setAssignmentMessage('');
    try {
      await assignOrganizer.mutateAsync({ userId: organizerUser.id });
      setAssignmentMessage(`${organizerUser.name} now has organizer access. Their activation fee was waived.`);
      setOrganizerUser(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListAdminUsersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListAdminOrganizerApplicationsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() }),
      ]);
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : 'Organizer access could not be assigned. Try again.');
    }
  };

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

      {assignmentMessage && <div role="status" className="mt-4 rounded-md border border-[#2b6840] bg-[#13281b] px-3 py-2 text-xs text-[#9de3ad]" data-testid="status-organizer-assigned">{assignmentMessage}</div>}
      {assignmentError && <div role="alert" className="mt-4 rounded-md border border-[#61382f] bg-[#291c18] px-3 py-2 text-xs text-[#f1b4a8]" data-testid="status-organizer-assignment-error">{assignmentError}</div>}
      {deletionMessage && <div role="status" className="mt-4 rounded-md border border-[#2b6840] bg-[#13281b] px-3 py-2 text-xs text-[#9de3ad]" data-testid="status-account-deleted">{deletionMessage}</div>}

      <section className="mt-5 rounded-md border border-[#392b25] bg-[#171b15] p-3 md:p-4" aria-labelledby="admin-deletion-requests-heading" data-testid="panel-account-deletion-requests">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 id="admin-deletion-requests-heading" className="text-sm font-bold">Account deletion requests</h4>
            <p className="mt-1 text-xs text-[#829889]">Requests stay pending if payments, payouts, or held ticket proceeds still need resolution.</p>
          </div>
          <button
            type="button"
            onClick={() => void deletionRequests.refetch()}
            disabled={deletionRequests.isFetching}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#493932] px-2.5 text-xs text-[#c6aaa1] hover:text-[#f0d8d1] disabled:opacity-50"
            data-testid="button-refresh-deletion-requests"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${deletionRequests.isFetching ? 'animate-spin' : ''}`} />Refresh
          </button>
        </div>
        {deletionRequests.isError ? (
          <div className="mt-3"><ErrorState message="Account deletion requests could not be loaded." onRetry={() => void deletionRequests.refetch()} /></div>
        ) : deletionRequests.isLoading ? (
          <div className="mt-3 space-y-2" aria-label="Loading account deletion requests">{Array.from({ length: 2 }, (_, index) => <Sk key={index} className="h-14" />)}</div>
        ) : deletionRequests.data?.length ? (
          <ul className="mt-3 divide-y divide-[#2a2b22]">
            {deletionRequests.data.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center gap-3 py-3" data-testid={`row-account-deletion-request-${request.id}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-[#dce8df]">{request.name || 'Account'}</div>
                  <div className="mt-0.5 break-all text-xs text-[#829889]">{request.email || request.userId}</div>
                  <div className="mt-1 text-[10px] text-[#718679]">
                    Requested {dateTime.format(new Date(request.requestedAt))}
                    {request.completedBy && request.completedAt
                      ? ` · completed ${dateTime.format(new Date(request.completedAt))} by ${request.completedBy}`
                      : ''}
                  </div>
                </div>
                <span className={`rounded border px-2 py-1 text-[10px] uppercase tracking-wide ${request.status === 'pending' ? 'border-[#5b5130] bg-[#2a2718] text-[#e4d58d]' : 'border-[#2b6840] bg-[#173322] text-[#8ee0a5]'}`}>
                  {request.status}
                </span>
                {request.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeletionError('');
                      setDeletionConfirmation('');
                      setDeletionTarget(request);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#75423a] px-2.5 text-xs text-[#e8a99e] hover:bg-[#291c18]"
                    data-testid={`button-review-deletion-request-${request.id}`}
                  >
                    <Eye className="h-3.5 w-3.5" />Review
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-3 rounded-md border border-[#203126] bg-[#0e1812] px-4 py-6 text-center text-sm text-[#829889]" data-testid="state-no-deletion-requests">
            No account deletion requests.
          </div>
        )}
      </section>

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
            <table className="w-full min-w-[1180px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1b2b21] text-[10px] font-semibold uppercase tracking-wide text-[#718679]">
                  <th scope="col" className="px-3 py-2.5">Contact</th>
                  <th scope="col" className="px-3 py-2.5">Role / organizer</th>
                  <th scope="col" className="px-3 py-2.5">Ticket service fee</th>
                  <th scope="col" className="px-3 py-2.5">Activation fee</th>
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
                      <span className={`mt-1 inline-flex rounded border px-1.5 py-0.5 text-[10px] capitalize ${statusTone(user.organizerStatus)}`} title={`Organizer application: ${organizerStatusLabel(user.organizerStatus, user.organizerFeeStatus, user.role)}`}>
                        {organizerStatusLabel(user.organizerStatus, user.organizerFeeStatus, user.role)}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {user.role === 'organizer'
                        ? <><div className="font-medium tabular-nums text-[#dce8df]">{user.serviceFeePercent}%</div><div className="mt-0.5 text-[10px] text-[#829889]">{user.serviceFeePercent === 0 ? 'Waived' : 'Deducted from sale'}</div></>
                        : <span className="text-xs text-[#718679]">—</span>}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {user.organizerFeeAmount === null
                        ? <span className="text-xs text-[#718679]">—</span>
                        : <>
                            <div className="font-medium tabular-nums text-[#dce8df]">UGX {number.format(user.organizerFeeAmount)}</div>
                            <div className="mt-0.5 text-[10px] capitalize text-[#829889]">{user.organizerFeeStatus}</div>
                          </>}
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums text-[#dce8df]">{number.format(user.paidTickets)}</td>
                    <td className="px-3 py-3 tabular-nums text-[#b9ccbf]">{number.format(user.paidOrders)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-[#829889]">{lastActiveLabel(user.lastActiveAt)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-[#829889]">{dateTime.format(new Date(user.createdAt))}</td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {user.role !== 'organizer' && (
                          <button
                            type="button"
                            onClick={() => { setAssignmentError(''); setOrganizerUser(user); }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2b6840] px-2.5 text-xs text-[#91dba4] hover:bg-[#173322]"
                            aria-label={`Assign organizer access to ${user.name}`}
                            data-testid={`button-assign-organizer-${user.id}`}
                          >
                            <UserPlus className="h-3.5 w-3.5" />Make organizer
                          </button>
                        )}
                        {user.organizerStatus === 'pending_payment' && user.organizerFeeStatus === 'pending' && user.organizerFeeAmount !== null && !user.hasActiveFeePayment && (
                          <button type="button" onClick={() => openFeeEditor(user)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2b6840] px-2.5 text-xs text-[#91dba4] hover:bg-[#173322]" aria-label={`Reduce activation fee for ${user.name}`} data-testid={`button-adjust-organizer-fee-${user.id}`}>
                            <SlidersHorizontal className="h-3.5 w-3.5" />Adjust fee
                          </button>
                        )}
                        {user.organizerStatus === 'pending_payment' && user.hasActiveFeePayment && <span className="text-[10px] text-[#829889]">Payment started</span>}
                        {user.role === 'organizer' && (
                          <button type="button" onClick={() => openServiceFeeEditor(user)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2b6840] px-2.5 text-xs text-[#91dba4] hover:bg-[#173322]" aria-label={`Adjust ticket service fee for ${user.name}`} data-testid={`button-adjust-organizer-service-fee-${user.id}`}>
                            <SlidersHorizontal className="h-3.5 w-3.5" />Adjust ticket fee
                          </button>
                        )}
                        <button type="button" onClick={() => setSelected(user)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-xs text-[#a6b8ac] hover:border-[#386447] hover:text-[#e7efe9]" aria-label={`View ${user.name}`} data-testid={`button-view-admin-user-${user.id}`}>
                          <Eye className="h-3.5 w-3.5" />View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!users.data?.users.length && (
                  <tr><td colSpan={9} className="px-3 py-10 text-center text-sm text-[#829889]">No accounts match this search.</td></tr>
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
      <Dialog open={!!deletionTarget} onOpenChange={(open) => {
        if (!open && !completeDeletionRequest.isPending) {
          setDeletionTarget(null);
          setDeletionConfirmation('');
          setDeletionError('');
        }
      }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto border-[#653b34] bg-[#171713] sm:rounded-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#f0d8d1]">
              <AlertTriangle className="h-5 w-5 text-[#f0857a]" />Permanently delete this account?
            </DialogTitle>
            <DialogDescription className="text-[#c8aaa2]">
              {deletionTarget?.name || 'This account'} ({deletionTarget?.email || deletionTarget?.userId}) requested deletion.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-[#75423a] bg-[#241715] p-3 text-xs leading-relaxed text-[#e1c4bd]">
            This permanently removes the sign-in account, its tickets, owned events and those events’ tickets, organizer application and payout records, and push subscriptions. It cannot be undone. The request will remain pending if payments, payouts, or held ticket proceeds are unresolved.
          </div>
          <label htmlFor="admin-delete-account-confirmation" className="vt-label mt-1 text-[#e8c2bc]">Type DELETE to confirm</label>
          <input
            id="admin-delete-account-confirmation"
            className="vt-input border-[#75423a] focus:border-[#f0857a]"
            value={deletionConfirmation}
            onChange={(event) => setDeletionConfirmation(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            data-testid="input-admin-delete-account-confirmation"
          />
          {deletionError && <p className="text-sm text-[#f3a69c]" role="alert" data-testid="status-admin-delete-account-error">{deletionError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setDeletionTarget(null); setDeletionConfirmation(''); setDeletionError(''); }}
              disabled={completeDeletionRequest.isPending}
              className="vt-btn vt-ghost"
            >Cancel</button>
            <button
              type="button"
              onClick={() => void confirmAccountDeletion()}
              disabled={deletionConfirmation !== 'DELETE' || completeDeletionRequest.isPending}
              className="vt-btn vt-danger disabled:opacity-50"
              data-testid="button-confirm-admin-account-deletion"
            >
              <Trash2 className="h-4 w-4" />{completeDeletionRequest.isPending ? 'Deleting…' : 'Permanently delete'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!organizerUser} onOpenChange={(open) => { if (!open && !assignOrganizer.isPending) setOrganizerUser(null); }}>
        <DialogContent className="border-[#213528] bg-[#111D17] sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Assign organizer access</DialogTitle>
            <DialogDescription className="text-[#7E9A88]">
              {organizerUser?.name} will be activated immediately. This skips the NIN and ID-photo review and waives the one-time activation fee. Their ticket sales use the standard 6% ViTicket fee unless an admin changes it later.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-[#5b5130] bg-[#2a2718] p-3 text-xs leading-relaxed text-[#e4d58d]">
            An activation-fee payment already in progress must finish before access can be assigned. Organizer access only applies to events this account owns.
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setOrganizerUser(null)} disabled={assignOrganizer.isPending} className="vt-btn vt-ghost">Cancel</button>
            <button
              type="button"
              onClick={() => void confirmOrganizerAssignment()}
              disabled={assignOrganizer.isPending}
              className="vt-btn vt-primary disabled:opacity-50"
              data-testid="button-confirm-organizer-assignment"
            >
              {assignOrganizer.isPending ? 'Activating…' : 'Activate organizer'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!feeUser} onOpenChange={(open) => { if (!open && !adjustActivationFee.isPending) setFeeUser(null); }}>
        <DialogContent className="border-[#213528] bg-[#111D17] sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Reduce organizer activation fee</DialogTitle>
            <DialogDescription className="text-[#7E9A88]">
              {feeUser?.name} currently has a UGX {number.format(currentFee)} fee. You can only lower it while no payment is active.
            </DialogDescription>
          </DialogHeader>
          <label className="mt-2 block text-xs font-medium text-[#a6b8ac]" htmlFor="admin-organizer-fee-amount">New fee amount (UGX)</label>
          <input
            id="admin-organizer-fee-amount"
            type="number"
            min={0}
            max={Math.max(0, currentFee - 1)}
            step={1}
            inputMode="numeric"
            value={feeAmount}
            onChange={(event) => setFeeAmount(event.target.value)}
            className="vt-input mt-1"
            placeholder={`0 or 500–${Math.max(0, currentFee - 1)}`}
            aria-describedby="admin-organizer-fee-help"
          />
          <div id="admin-organizer-fee-help" className="mt-2 rounded-md border border-[#203126] bg-[#0e1812] p-3 text-xs leading-relaxed text-[#9ab1a0]">
            {requestedFee === 0
              ? 'Setting UGX 0 waives the activation fee and moves the application to admin review.'
              : Number.isInteger(requestedFee) && requestedFee > 0 && requestedFee < 500
                ? 'A paid activation fee must be at least UGX 500. Enter 0 to waive it.'
                : Number.isInteger(requestedFee) && requestedFee >= 500
                ? `The organizer will pay UGX ${number.format(requestedFee)} using mobile money.`
                : 'Enter a whole UGX amount below the current fee. A payment already started cannot be changed.'}
          </div>
          {feeError && <p role="alert" className="text-xs text-[#f0a89c]">{feeError}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setFeeUser(null)} disabled={adjustActivationFee.isPending} className="vt-btn vt-ghost">Cancel</button>
            <button type="button" onClick={() => void saveFee()} disabled={!feeIsValid || adjustActivationFee.isPending} className="vt-btn vt-primary disabled:opacity-50" data-testid="button-save-organizer-fee">
              {adjustActivationFee.isPending ? 'Saving…' : requestedFee === 0 ? 'Waive fee and send to review' : 'Apply reduced fee'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!serviceFeeUser} onOpenChange={(open) => { if (!open && !adjustServiceFee.isPending) setServiceFeeUser(null); }}>
        <DialogContent className="border-[#213528] bg-[#111D17] sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Adjust ticket service fee</DialogTitle>
            <DialogDescription className="text-[#7E9A88]">
              {serviceFeeUser?.name} currently has a {serviceFeeUser?.serviceFeePercent}% ViTicket service fee. The change applies to new reservations; existing holds and paid tickets keep their original rate.
            </DialogDescription>
          </DialogHeader>
          <label className="mt-2 block text-xs font-medium text-[#a6b8ac]" htmlFor="admin-organizer-service-fee-percent">New rate (%)</label>
          <input
            id="admin-organizer-service-fee-percent"
            type="number"
            min={0}
            max={6}
            step={0.01}
            inputMode="decimal"
            value={serviceFeeInput}
            onChange={(event) => setServiceFeeInput(event.target.value)}
            className="vt-input mt-1"
            placeholder="0–6"
            aria-describedby="admin-organizer-service-fee-help"
            data-testid="input-organizer-service-fee-percent"
          />
          <div id="admin-organizer-service-fee-help" className="mt-2 rounded-md border border-[#203126] bg-[#0e1812] p-3 text-xs leading-relaxed text-[#9ab1a0]">
            {serviceFeeInput === '0'
              ? 'A 0% rate waives ViTicket’s service fee. The organizer receives the full ticket sale amount.'
              : Number.isFinite(requestedServiceFee) && requestedServiceFee >= 0 && requestedServiceFee <= 6
                ? `ViTicket will deduct ${requestedServiceFee}% from each new ticket sale; it will not be added to the buyer’s price.`
                : 'Enter a rate from 0% to 6%, using up to two decimal places.'}
          </div>
          {serviceFeeError && <p role="alert" className="text-xs text-[#f0a89c]">{serviceFeeError}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setServiceFeeUser(null)} disabled={adjustServiceFee.isPending} className="vt-btn vt-ghost">Cancel</button>
            <button type="button" onClick={() => void saveServiceFee()} disabled={!serviceFeeIsValid || adjustServiceFee.isPending} className="vt-btn vt-primary disabled:opacity-50" data-testid="button-save-organizer-service-fee">
              {adjustServiceFee.isPending ? 'Saving…' : 'Save rate'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
