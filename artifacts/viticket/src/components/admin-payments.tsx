import { CheckCircle2, CreditCard, RefreshCw, WalletCards, XCircle } from 'lucide-react';
import { useState } from 'react';
import {
  getGetAdminPaymentsQueryKey,
  useGetAdminPayments,
  type AdminPayment,
  type AdminPaymentStatus,
} from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';

const money = (amount: number) => `UGX ${new Intl.NumberFormat('en-UG').format(amount)}`;
const dateTime = (value: string) => new Intl.DateTimeFormat('en-UG', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value));

const FILTERS: { value: 'all' | AdminPaymentStatus; label: string }[] = [
  { value: 'all', label: 'All payments' },
  { value: 'paid', label: 'Successful' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
];

function PaymentStatus({ status }: { status: AdminPaymentStatus }) {
  const tone = status === 'paid'
    ? 'border-[#2b6840] bg-[#173322] text-[#8ee0a5]'
    : status === 'pending'
      ? 'border-[#5b5130] bg-[#2a2718] text-[#e4d58d]'
      : 'border-[#5a3731] bg-[#2b1c19] text-[#e5a79d]';
  return <span className={`inline-flex rounded-md border px-2 py-1 text-[10px] font-semibold capitalize ${tone}`}>{status}</span>;
}

function PaymentRow({ payment }: { payment: AdminPayment }) {
  return <tr className="border-b border-[#1b2b21] last:border-0 hover:bg-[#111f17]" data-testid={`row-admin-payment-${payment.id}`}>
    <td className="px-4 py-3.5">
      <div className="max-w-[320px] truncate text-[12px] font-semibold text-[#e5eee8]" title={payment.title}>{payment.title}</div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#789080]">
        <span className="capitalize">{payment.source === 'organizer_activation' ? 'Organizer activation' : 'Ticket sale'}</span>
        <span aria-hidden="true">·</span>
        <code className="max-w-[210px] truncate" title={payment.reference}>{payment.reference}</code>
      </div>
      <div className="mt-1 max-w-[320px] truncate text-[9px] text-[#647b6c]" title={`Record ${payment.id} · Transaction ${payment.transactionId || 'not assigned yet'}`}>
        Record: <code>{payment.id}</code> · Transaction: <code>{payment.transactionId || 'not assigned yet'}</code>
      </div>
    </td>
    <td className="px-4 py-3.5">
      <div className="text-[11px] font-semibold text-[#dce8df]">{payment.userName}</div>
      <div className="mt-1 max-w-[190px] truncate font-mono text-[9px] text-[#718679]" title={payment.accountId}>{payment.accountId}</div>
    </td>
    <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[#b8c8bd]">{payment.phoneNumber || 'Not recorded'}</td>
    <td className="whitespace-nowrap px-4 py-3.5 text-right text-[12px] font-bold tabular-nums">{money(payment.amount)}</td>
    <td className="px-4 py-3.5"><PaymentStatus status={payment.status} /></td>
    <td className="max-w-[260px] px-4 py-3.5 text-[10px] text-[#e5a79d]">
      {payment.failureReason
        ? <span className="block max-w-[260px] truncate" title={payment.failureReason}>{payment.failureReason}</span>
        : <span className="text-[#647b6c]">—</span>}
    </td>
    <td className="whitespace-nowrap px-4 py-3.5 text-[10px] text-[#91a398]">
      <div>{dateTime(payment.createdAt)}</div>
      <div className="mt-1 text-[9px] text-[#647b6c]">Updated {dateTime(payment.updatedAt)}</div>
    </td>
  </tr>;
}

export function AdminPayments() {
  const [filter, setFilter] = useState<'all' | AdminPaymentStatus>('all');
  const payments = useGetAdminPayments({
    query: {
      queryKey: getGetAdminPaymentsQueryKey(),
      refetchInterval: 30_000,
      refetchOnMount: 'always',
    },
  });
  const rows = payments.data?.payments.filter((item) => filter === 'all' || item.status === filter) ?? [];
  const metrics = [
    { label: 'Paid amount', value: money(payments.data?.paidAmount ?? 0), note: 'Tickets + activation fees', icon: WalletCards, color: '#8ee0a5' },
    { label: 'Successful payments', value: new Intl.NumberFormat('en-UG').format(payments.data?.successfulCount ?? 0), icon: CheckCircle2, color: '#39cc6b' },
    { label: 'Pending payments', value: new Intl.NumberFormat('en-UG').format(payments.data?.pendingCount ?? 0), icon: CreditCard, color: '#e4d58d' },
    { label: 'Failed payments', value: new Intl.NumberFormat('en-UG').format(payments.data?.failedCount ?? 0), icon: XCircle, color: '#e5a79d' },
  ];

  if (payments.isError) {
    return <ErrorState message="Payment records could not be loaded." onRetry={() => void payments.refetch()} />;
  }

  return <div className="space-y-4" data-testid="panel-admin-payments">
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Payment totals">
      {payments.isLoading || !payments.data
        ? Array.from({ length: 4 }, (_, index) => <Sk key={index} className="h-[118px] rounded-xl" />)
        : metrics.map(({ label, value, note, icon: Icon, color }) => <article key={label} className="min-h-[118px] rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5 flex flex-col justify-between" data-testid={`payment-metric-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[.11em] text-[#829889]"><span>{label}</span><Icon className="h-4 w-4 shrink-0" style={{ color }} /></div>
          <div><div className="text-[20px] font-bold tracking-tight tabular-nums md:text-[23px]">{value}</div>{note && <div className="mt-1 text-[10px] text-[#73897a]">{note}</div>}</div>
        </article>)}
    </div>

    <section className="overflow-hidden rounded-xl border border-[#1b2b21] bg-[#101c15]" aria-labelledby="admin-payment-records-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1b2b21] px-4 py-4 md:px-5">
        <div>
          <h3 id="admin-payment-records-heading" className="text-[13px] font-bold">Payment records</h3>
          <p className="mt-1 text-[10px] text-[#73897a]">Latest 100 records, with account, payment number, reference, status and failure details</p>
        </div>
        <button type="button" onClick={() => void payments.refetch()} disabled={payments.isFetching} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#294332] px-2.5 text-[10px] font-semibold text-[#a9bdb0] hover:text-[#e7efe9] disabled:opacity-50" data-testid="button-refresh-admin-payments">
          <RefreshCw className={`h-3.5 w-3.5 ${payments.isFetching ? 'animate-spin' : ''}`} />Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[#1b2b21] px-4 py-3 md:px-5" role="group" aria-label="Filter payment records">
        {FILTERS.map((option) => <button key={option.value} type="button" aria-pressed={filter === option.value} onClick={() => setFilter(option.value)} className={`rounded-md px-3 py-1.5 text-[10px] font-semibold transition-colors ${filter === option.value ? 'bg-[#173322] text-[#8ee0a5]' : 'text-[#91a398] hover:bg-[#14221a]'}`} data-testid={`filter-admin-payments-${option.value}`}>{option.label}</button>)}
      </div>

      {payments.isLoading ? <div className="space-y-3 p-4">{Array.from({ length: 4 }, (_, index) => <Sk key={index} className="h-12" />)}</div>
        : rows.length ? <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] text-left">
            <thead className="bg-[#0d1711] text-[9px] font-bold uppercase tracking-[.13em] text-[#718679]">
              <tr><th className="px-4 py-3">Payment and reference</th><th className="px-4 py-3">User account</th><th className="px-4 py-3">Phone used</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Failure reason</th><th className="px-4 py-3">Date</th></tr>
            </thead>
            <tbody>{rows.map((payment) => <PaymentRow key={`${payment.source}-${payment.id}`} payment={payment} />)}</tbody>
          </table>
        </div> : <div className="px-5 py-10 text-center" data-testid="state-empty-admin-payments">
          <CreditCard className="mx-auto h-7 w-7 text-[#52735e]" />
          <p className="mt-3 text-sm font-semibold">No payments in this view</p>
          <p className="mt-1 text-xs text-[#7e9a88]">{filter === 'all' ? 'Ticket and organizer activation payments will appear here.' : `There are no ${filter} payments in the latest records.`}</p>
        </div>}
    </section>
  </div>;
}
