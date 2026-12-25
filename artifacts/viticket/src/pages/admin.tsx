import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import {
  Activity, ArrowUpRight, CreditCard, Eye, EyeOff, FileCheck2, Globe2,
  LayoutDashboard, LockKeyhole, LogOut, Pencil, RotateCcw, Save, ShieldCheck, Star, Trash2, UnlockKeyhole,
  Users, Wallet, Wifi,
} from 'lucide-react';
import {
  getGetAdminOverviewQueryKey, getGetAdminPaymentsQueryKey, getGetAdminPerformanceQueryKey, getGetAdminVisitsQueryKey, getGetAdminPresenceQueryKey, getGetAdminSessionQueryKey, getGetAdminSiteContentQueryKey, getGetDiscoveryQueryKey,
  getListEventsQueryKey,
  getGetSiteContentQueryKey, getListAdminEventsQueryKey, getListAdminOrganizerApplicationsQueryKey,
  getListAdminUsersQueryKey,
  useGetAccount, useGetAdminOverview, useGetAdminSession, useGetAdminSiteContent,
  useListAdminEvents, useListAdminOrganizerApplications, useLockAdminDashboard,
  useDeleteAdminEvent, useReviewAdminOrganizerApplication, useUnlockAdminDashboard, useUpdateAdminEvent,
  useUpdateAdminSiteContent,
} from '@workspace/api-client-react';
import { useForm } from 'react-hook-form';
import type { AdminEvent, SiteContent } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';
import { EventFormSheet } from '@/components/event-form';
import { AdminPerformance } from '@/components/admin-performance';
import { AdminVisitAnalytics } from '@/components/admin-visit-analytics';
import { AdminPayments } from '@/components/admin-payments';
import { AdminLiveUsers } from '@/components/admin-live-users';
import { AdminUsers } from '@/components/admin-users';
import { errMsg, usePageMeta } from '@/lib/viticket';

const money = (n: number) => `UGX ${new Intl.NumberFormat('en-UG').format(n)}`;
const stamp = (value: string) => new Intl.DateTimeFormat('en-UG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const clearAdminData = (client: QueryClient) => {
  client.removeQueries({ queryKey: getGetAdminOverviewQueryKey() });
  client.removeQueries({ queryKey: getGetAdminPaymentsQueryKey() });
  client.removeQueries({ queryKey: getGetAdminPresenceQueryKey() });
  client.removeQueries({ queryKey: getGetAdminPerformanceQueryKey() });
  client.removeQueries({ queryKey: getGetAdminVisitsQueryKey() });
  client.removeQueries({ queryKey: getGetAdminSiteContentQueryKey() });
  client.removeQueries({ queryKey: getListAdminEventsQueryKey() });
  client.removeQueries({ queryKey: getListAdminOrganizerApplicationsQueryKey() });
  client.removeQueries({ queryKey: getListAdminUsersQueryKey() });
};

function Metric({ label, value, icon: Icon, note }: { label: string; value: string; icon: typeof Users; note?: string }) {
  return <article className="min-h-[118px] rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5 flex flex-col justify-between" data-testid={`metric-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[.11em] text-[#829889]"><span className="truncate">{label}</span><Icon className="w-4 h-4 shrink-0 text-[#39cc6b]" /></div>
    <div><div className="text-[23px] md:text-[25px] font-bold tracking-tight tabular-nums">{value}</div>{note && <div className="text-[10px] text-[#73897a] mt-1 truncate">{note}</div>}</div>
  </article>;
}

function Status({ value }: { value: string }) {
  const tone = value === 'approved' || value === 'paid' || value === 'waived' || value === 'published'
    ? 'border-[#2b6840] bg-[#173322] text-[#8ee0a5]'
    : value === 'rejected' || value === 'hidden' || value === 'deleted'
      ? 'border-[#5a3731] bg-[#2b1c19] text-[#e5a79d]'
      : 'border-[#5b5130] bg-[#2a2718] text-[#e4d58d]';
  return <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-semibold capitalize ${tone}`}>{value.replace('_', ' ')}</span>;
}

const ADMIN_SECTIONS = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'live-users', label: 'Live users', icon: Wifi },
  { id: 'performance', label: 'Performance', icon: Activity },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'applications', label: 'Applications', icon: FileCheck2 },
  { id: 'events', label: 'Events', icon: Globe2 },
  { id: 'homepage', label: 'Homepage CMS', icon: Save },
] as const;

function AdminSidebar({ active, unlocked, pendingCount, onLock, lockPending, onSelect }: {
  active: string;
  unlocked: boolean;
  pendingCount: number;
  onLock: () => void;
  lockPending: boolean;
  onSelect: (id: string) => void;
}) {
  return <>
    <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-[224px] md:shrink-0 md:flex-col border-r border-[#17251d] bg-[#101c15]">
      <div className="flex h-[62px] items-center gap-3 border-b border-[#17251d] px-5">
        <div className="grid h-7 w-7 place-items-center rounded-md border border-[#1d5631] bg-[#123b25] text-[#39d675]"><ShieldCheck className="h-4 w-4" /></div>
        <span className="text-[12px] font-extrabold tracking-[.02em] text-[#40d774]">VITICKET ADMIN</span>
      </div>
      <nav aria-label="Admin sections" role="tablist" aria-orientation="vertical" className="flex-1 space-y-1 overflow-y-auto p-3 pt-4">
        {ADMIN_SECTIONS.map(({ id, label, icon: Icon }) => {
          const disabled = !unlocked && id !== 'overview';
          return <button key={id} id={`admin-tab-${id}`} type="button" role="tab" aria-selected={active === id} aria-controls={`admin-panel-${id}`} disabled={disabled} onClick={() => onSelect(id)}
            className={`flex h-10 w-full items-center gap-3 rounded px-3 text-left text-[12px] font-medium transition-colors ${active === id ? 'bg-[#123b25] text-[#43d976]' : 'text-[#91a398] hover:bg-[#14221a] hover:text-[#dce8df]'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            data-testid={`admin-nav-${id}`}>
            <Icon className="h-4 w-4 shrink-0" /><span className="flex-1">{label}</span>
            {id === 'applications' && pendingCount > 0 && <span className="rounded-full bg-[#1e3527] px-2 py-0.5 text-[10px] text-[#bbd2c2]">{pendingCount}</span>}
          </button>;
        })}
        <div className="px-3 pb-1 pt-5 text-[9px] font-bold uppercase tracking-[.17em] text-[#5d7567]">Public experience</div>
        <a href={import.meta.env.BASE_URL || '/'} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center gap-3 rounded-md px-3 text-[12px] font-medium text-[#91a398] transition-colors hover:bg-[#14221a] hover:text-[#dce8df]" data-testid="admin-view-site"><Eye className="h-4 w-4" />View site<ArrowUpRight className="ml-auto h-3 w-3" /></a>
      </nav>
      <div className="border-t border-[#17251d] p-3">
        {unlocked && <button type="button" onClick={onLock} disabled={lockPending} className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-[12px] text-[#91a398] transition-colors hover:bg-[#14221a] hover:text-[#dce8df]" data-testid="button-lock-admin"><LockKeyhole className="h-4 w-4" />{lockPending ? 'Locking…' : 'Lock dashboard'}</button>}
        {!unlocked && <div className="flex h-10 items-center gap-3 rounded-md px-3 text-[12px] text-[#718679]"><LockKeyhole className="h-4 w-4" />Password protected</div>}
      </div>
    </aside>
  </>;
}

export default function AdminPage() {
  usePageMeta('Platform administration', 'Review applications, events and homepage content.');
  const qc = useQueryClient();
  const account = useGetAccount();
  const session = useGetAdminSession({ query: { enabled: true, queryKey: getGetAdminSessionQueryKey(), refetchInterval: 60_000 } });
  const authorized = account.data?.isAdmin === true && session.data?.isAdmin === true;
  const unlocked = authorized && session.data?.unlocked === true;
  const overview = useGetAdminOverview({ query: { enabled: unlocked, queryKey: getGetAdminOverviewQueryKey() } });
  const content = useGetAdminSiteContent({ query: { enabled: unlocked, queryKey: getGetAdminSiteContentQueryKey() } });
  const events = useListAdminEvents({ query: { enabled: unlocked, queryKey: getListAdminEventsQueryKey() } });
  const applications = useListAdminOrganizerApplications({ query: { enabled: unlocked, queryKey: getListAdminOrganizerApplicationsQueryKey() } });
  const unlock = useUnlockAdminDashboard();
  const lock = useLockAdminDashboard();
  const updateContent = useUpdateAdminSiteContent();
  const updateEvent = useUpdateAdminEvent();
  const deleteEvent = useDeleteAdminEvent();
  const review = useReviewAdminOrganizerApplication();
  const [password, setPassword] = useState('');
  const [actionError, setActionError] = useState('');
  const [activeSection, setActiveSection] = useState('overview');
  const [editingEvent, setEditingEvent] = useState<AdminEvent | null>(null);
  const [eventFormOpen, setEventFormOpen] = useState(false);
  const form = useForm<SiteContent>({ defaultValues: { title: '', subtitle: '', announcement: '', about: '' } });
  useEffect(() => {
    if (content.data && !form.formState.isDirty) {
      form.reset({ ...content.data, announcement: content.data.announcement ?? '' });
    }
  }, [content.data, form, form.formState.isDirty]);
  useEffect(() => {
    if (session.data && (!authorized || session.data.unlocked !== true)) clearAdminData(qc);
  }, [session.data, authorized, qc]);

  const invalidateAdmin = () => {
    void qc.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() });
    void qc.invalidateQueries({ queryKey: getListAdminOrganizerApplicationsQueryKey() });
    void qc.invalidateQueries({ queryKey: getListAdminEventsQueryKey() });
    void qc.invalidateQueries({ queryKey: getListEventsQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetDiscoveryQueryKey() });
  };
  const handleDeleteEvent = (event: AdminEvent) => {
    const accepted = window.confirm(
      `Remove “${event.title}” from the public site? New bookings will stop. Existing tickets and payment history will be kept. You can restore the event later.`,
    );
    if (!accepted) return;
    setActionError('');
    deleteEvent.mutate({ id: event.id }, {
      onSuccess: invalidateAdmin,
      onError: (error) => setActionError(errMsg(error)),
    });
  };
  const saveContent = form.handleSubmit(async (values) => {
    setActionError('');
    try {
      const saved = await updateContent.mutateAsync({ data: { ...values, announcement: values.announcement?.trim() || null } });
      form.reset({ ...saved, announcement: saved.announcement ?? '' });
      qc.setQueryData(getGetAdminSiteContentQueryKey(), saved);
      qc.setQueryData(getGetSiteContentQueryKey(), saved);
      void qc.invalidateQueries({ queryKey: getGetSiteContentQueryKey() });
    } catch (e) { setActionError(errMsg(e)); }
  });

  if (account.isLoading || session.isLoading) return <div className="mx-auto max-w-7xl px-4 md:px-8 py-10"><Sk className="h-12 w-64 mb-7" /><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{Array.from({ length: 4 }, (_, i) => <Sk key={i} className="h-32 rounded-xl" />)}</div><Sk className="h-72 mt-5 rounded-xl" /></div>;
  if (account.isError || session.isError) return <div className="mx-auto max-w-3xl px-4 py-16"><ErrorState message="Admin access could not be checked." onRetry={() => { void account.refetch(); void session.refetch(); }} /></div>;
  if (!authorized) return <div className="mx-auto max-w-xl px-4 py-20"><div className="vt-surface p-8 text-center"><ShieldCheck className="mx-auto w-8 h-8 text-[#22C35D]" /><h1 className="mt-4 text-2xl font-bold">Administrator access required</h1><p className="mt-2 text-sm text-[#7E9A88]">This workspace is only available to authorized Viticket administrators.</p><Link href="/" className="vt-btn vt-ghost mt-6">Return to site</Link></div></div>;

  const handleUnlock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setActionError('');
    try {
      await unlock.mutateAsync({ data: { password } });
      setPassword('');
      await qc.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() });
    } catch (error) { setActionError(errMsg(error)); }
  };
  const handleLock = async () => {
    setActionError('');
    try {
      await lock.mutateAsync();
      await qc.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() });
      clearAdminData(qc);
    } catch (error) { setActionError(errMsg(error)); }
  };

  const overviewData = overview.data;
  const activity = [
    { label: 'Paid tickets', value: overviewData?.paidTicketCount ?? 0, color: '#21c1c2' },
    { label: 'Published events', value: overviewData?.publishedEventCount ?? 0, color: '#26c16b' },
    { label: 'Organizers', value: overviewData?.organizerCount ?? 0, color: '#8581ef' },
    { label: 'Applications to review', value: overviewData?.pendingApplicationCount ?? 0, color: '#dfb941' },
  ];
  const maxActivity = Math.max(1, ...activity.map((item) => item.value));
  const pendingCount = overviewData?.pendingApplicationCount ?? applications.data?.filter((app) => app.status === 'pending_review').length ?? 0;
  const activeLabel = ADMIN_SECTIONS.find((section) => section.id === activeSection)?.label ?? 'Dashboard';

  return <div className="min-h-[100dvh] bg-[#09130e] md:flex">
    <AdminSidebar active={activeSection} unlocked={unlocked} pendingCount={pendingCount} onLock={() => void handleLock()} lockPending={lock.isPending} onSelect={setActiveSection} />
    <main className="min-w-0 flex-1">
      <div className="border-b border-[#17251d] bg-[#0b1710] px-4 py-3 md:hidden">
        <div className="flex items-center gap-2 text-[12px] font-extrabold tracking-[.03em] text-[#40d774]"><ShieldCheck className="h-4 w-4" />VITICKET ADMIN</div>
        <nav aria-label="Admin sections" role="tablist" aria-orientation="vertical" className="mt-3 flex max-h-[34vh] flex-col gap-1 overflow-y-auto pr-1">
          {ADMIN_SECTIONS.map(({ id, label, icon: Icon }) => <button key={id} id={`mobile-admin-tab-${id}`} type="button" role="tab" aria-selected={activeSection === id} aria-controls={`admin-panel-${id}`} disabled={!unlocked && id !== 'overview'} onClick={() => setActiveSection(id)} className={`inline-flex min-h-9 w-full shrink-0 items-center gap-2 rounded-md px-3 py-2 text-left text-[11px] ${activeSection === id ? 'bg-[#123b25] text-[#43d976]' : 'text-[#91a398]'} ${!unlocked && id !== 'overview' ? 'opacity-50' : ''}`}><Icon className="h-3.5 w-3.5" />{label}</button>)}
        </nav>
      </div>
      <div className="mx-auto max-w-[1500px] px-4 py-5 md:px-7 md:py-7 xl:px-8">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4 md:mb-7">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-[.2em] text-[#39cc6b]">Platform control</div>
            <h1 className="mt-1 text-[25px] font-extrabold tracking-[-.035em] md:text-[29px]">{activeLabel}</h1>
            <p className="mt-1 text-[12px] text-[#7e9787]">{activeSection === 'overview' ? 'A clear view of your marketplace and public experience.' : `Manage ${activeLabel.toLowerCase()} for your marketplace.`}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="mr-1 hidden items-center gap-1.5 text-[10px] text-[#789080] sm:flex"><span className="status-dot !h-1.5 !w-1.5" />Live overview</span>
            <a href={import.meta.env.BASE_URL || '/'} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-[10px] font-semibold text-[#d9e5dc] hover:border-[#386447]" data-testid="button-view-site"><Eye className="h-3.5 w-3.5" />View site<ArrowUpRight className="h-3 w-3" /></a>
            {unlocked && <button type="button" onClick={() => void handleLock()} disabled={lock.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-[10px] font-semibold text-[#a6b8ac] hover:border-[#386447]" data-testid="button-lock-dashboard-mobile"><LockKeyhole className="h-3.5 w-3.5" />Lock</button>}
          </div>
        </header>

        {actionError && <div role="alert" className="mb-5 rounded-lg border border-[#61382f] bg-[#291c18] px-4 py-3 text-sm text-[#f1b4a8]" data-testid="status-admin-error">{actionError}</div>}
        {!unlocked ? <section className="mx-auto my-10 max-w-xl rounded-xl border border-[#1b2b21] bg-[#101c15] p-6 md:p-8" data-testid="panel-admin-unlock">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-[#2b6840] bg-[#1e3a24] text-[#22c35d]"><LockKeyhole className="h-5 w-5" /></div>
          <div className="mt-5 text-[10px] font-bold uppercase tracking-[.18em] text-[#39cc6b]">Protected workspace</div><h2 className="mt-2 text-2xl font-bold">Unlock the dashboard</h2><p className="mt-2 text-sm text-[#7e9a88]">Enter the admin dashboard password to load platform data and review sensitive applications.</p>
          <form onSubmit={handleUnlock} className="mt-6 space-y-3"><label className="vt-label" htmlFor="admin-password">Dashboard password</label><input id="admin-password" data-testid="input-admin-password" className="vt-input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /><button className="vt-btn vt-primary w-full" disabled={unlock.isPending} data-testid="button-unlock-admin"><UnlockKeyhole className="w-4 h-4" />{unlock.isPending ? 'Checking access…' : 'Unlock workspace'}</button></form>
        </section> : <>
          {activeSection === 'overview' && <section id="admin-panel-overview" role="tabpanel" aria-labelledby="admin-tab-overview" className="space-y-5">
          {overview.isError && <div className="mb-5"><ErrorState message="Overview metrics are unavailable." onRetry={() => void overview.refetch()} /></div>}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Platform metrics">
            {overview.isLoading || !overview.data ? Array.from({ length: 4 }, (_, i) => <Sk key={i} className="h-[118px] rounded-xl" />) : <>
              <Metric label="Events" value={String(overview.data.eventCount)} icon={Globe2} note={`${overview.data.publishedEventCount} published`} />
              <Metric label="Organizers" value={String(overview.data.organizerCount)} icon={Users} note={`${overview.data.pendingApplicationCount} to review`} />
              <Metric label="Paid tickets" value={new Intl.NumberFormat('en-UG').format(overview.data.paidTicketCount)} icon={FileCheck2} note="Verified purchases" />
              <Metric label="Ticket sales" value={money(overview.data.ticketRevenue)} icon={Wallet} note={`${money(overview.data.serviceFees)} Viticket system fees`} />
            </>}
          </div>

          <section className="mt-5 rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5" aria-labelledby="admin-activity-heading" data-testid="panel-platform-activity">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex items-center gap-2 text-[13px] font-bold"><Activity className="h-4 w-4 text-[#39cc6b]" /><h2 id="admin-activity-heading">Platform activity</h2></div><p className="mt-0.5 text-[10px] text-[#73897a]">Current totals across your marketplace — not a daily trend</p></div>
              <span className="rounded-md border border-[#24372b] bg-[#0d1711] px-2.5 py-1.5 text-[10px] text-[#92a697]">Live totals</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-4">
              {activity.map((item) => <div key={item.label} data-testid={`activity-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
                <div className="mb-2 flex items-center justify-between gap-2 text-[10px]"><span className="truncate text-[#849a8b]">{item.label}</span><span className="font-mono text-[#d7e4db]">{new Intl.NumberFormat('en-UG').format(item.value)}</span></div>
                <div className="h-[6px] overflow-hidden rounded-full bg-[#09130e]"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(item.value / maxActivity) * 100}%`, background: item.color }} /></div>
              </div>)}
            </div>
            {activity.every((item) => item.value === 0) && <p className="mt-4 text-xs text-[#73897a]">Platform activity will appear here as tickets, events and organizers are added.</p>}
            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[#1b2b21] pt-4 sm:grid-cols-4">
              {activity.map((item) => <div key={item.label} className="rounded-md bg-[#0b1710] px-3 py-2.5"><div className="truncate text-[9px] text-[#779080]">{item.label}</div><div className="mt-1 text-lg font-bold tabular-nums" style={{ color: item.color }}>{new Intl.NumberFormat('en-UG').format(item.value)}</div></div>)}
            </div>
          </section>
          </section>}

          {activeSection === 'live-users' && <section id="admin-panel-live-users" role="tabpanel" aria-labelledby="admin-tab-live-users" className="scroll-mt-5">
            <div className="mb-3">
              <div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Realtime</div>
              <h2 id="admin-live-users-heading" className="mt-1 text-[18px] font-bold">Users online</h2>
            </div>
            <AdminLiveUsers />
          </section>}

          {activeSection === 'performance' && <section id="admin-panel-performance" role="tabpanel" aria-labelledby="admin-tab-performance" className="scroll-mt-5">
            <div className="mb-3">
              <div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Performance</div>
              <h2 id="admin-performance-heading" className="mt-1 text-[18px] font-bold">Ticket sales analytics</h2>
            </div>
            <AdminPerformance />
            <div className="mt-7 border-t border-[#1b2b21] pt-6">
              <h3 className="mb-4 text-[16px] font-bold">Website and app visits</h3>
              <AdminVisitAnalytics />
            </div>
          </section>}

          {activeSection === 'payments' && <section id="admin-panel-payments" role="tabpanel" aria-labelledby="admin-tab-payments" className="scroll-mt-5">
            <div className="mb-3">
              <div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Transactions</div>
              <h2 id="admin-payments-heading" className="mt-1 text-[18px] font-bold">Payments</h2>
            </div>
            <AdminPayments />
          </section>}

          {activeSection === 'users' && <section id="admin-panel-users" role="tabpanel" aria-labelledby="admin-tab-users" className="scroll-mt-5">
            <div className="mb-3">
              <div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Accounts</div>
              <h2 id="admin-users-heading" className="mt-1 text-[18px] font-bold">Users</h2>
            </div>
            <AdminUsers />
          </section>}

          {activeSection === 'applications' && <section id="admin-panel-applications" role="tabpanel" aria-labelledby="admin-tab-applications" className="scroll-mt-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Trust & safety</div><h2 id="admin-applications-heading" className="mt-1 text-[18px] font-bold">Organizer applications</h2></div><span className="text-[10px] text-[#7e9787]">ID images remain protected while the dashboard is unlocked.</span></div>
            {applications.isError ? <ErrorState message="Applications could not be loaded." onRetry={() => void applications.refetch()} /> : applications.isLoading ? <div className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-5 space-y-3">{Array.from({ length: 3 }, (_, i) => <Sk key={i} className="h-16" />)}</div> : applications.data?.length ? <div className="space-y-3">
              {applications.data.map((app) => <ApplicationReview key={app.id} app={app} onReview={async (status, adminNote) => { await review.mutateAsync({ id: app.id, data: { status, adminNote } }); invalidateAdmin(); }} busy={review.isPending} />)}
            </div> : <div className="rounded-xl border border-[#1b2b21] bg-[#101c15] px-6 py-9 text-center" data-testid="state-empty-applications"><FileCheck2 className="mx-auto h-7 w-7 text-[#52735e]" /><h3 className="mt-3 text-sm font-semibold">No applications in the queue</h3><p className="mt-1 text-xs text-[#7e9a88]">New organizer submissions will appear here.</p></div>}
          </section>}

          {activeSection === 'events' && <section id="admin-panel-events" role="tabpanel" aria-labelledby="admin-tab-events" className="scroll-mt-5">
            <div className="mb-3"><div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Marketplace</div><h2 id="admin-events-heading" className="mt-1 text-[18px] font-bold">Event management</h2></div>
            {events.isError ? <ErrorState message="The event list could not be loaded." onRetry={() => void events.refetch()} /> : events.isLoading ? <div className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-5 space-y-3">{Array.from({ length: 4 }, (_, i) => <Sk key={i} className="h-14" />)}</div> : events.data?.length ? <div className="overflow-hidden rounded-xl border border-[#1b2b21] bg-[#101c15]">
              <div className="hidden md:grid grid-cols-[minmax(0,1.6fr)_1fr_130px_170px] gap-4 border-b border-[#1b2b21] px-5 py-3 text-[9px] font-bold uppercase tracking-[.14em] text-[#7e9a88]"><span>Event</span><span>Organizer</span><span>Status</span><span>Controls</span></div>
              {events.data.map((event) => <div key={event.id} data-testid={`row-admin-event-${event.id}`} className="grid items-center gap-3 border-b border-[#1b2b21] px-4 py-4 last:border-b-0 md:grid-cols-[minmax(0,1.6fr)_1fr_130px_170px] md:gap-4 md:px-5">
                <div className="min-w-0"><div className="truncate text-[12px] font-semibold">{event.title}</div><div className="mt-1 text-[10px] text-[#7e9a88]">{event.city} · {stamp(event.startsAt)}</div></div><div className="truncate text-[10px] text-[#9ab1a0]">Owner {event.ownerId}</div><div><Status value={event.archived ? 'deleted' : event.visibility} /></div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" aria-label={`Edit ${event.title}`} title="Edit event" data-testid={`button-edit-admin-event-${event.id}`} className="grid h-8 w-8 place-items-center rounded-md border border-[#294332] text-[#9ab1a0] hover:text-[#e7efe9]" onClick={() => { setEditingEvent(event); setEventFormOpen(true); }}><Pencil className="h-4 w-4" /></button>
                  {event.archived ? <button type="button" aria-label={`Restore ${event.title}`} title="Restore event" data-testid={`button-restore-event-${event.id}`} className="grid h-8 w-8 place-items-center rounded-md border border-[#2b6840] text-[#8ee0a5] hover:bg-[#173322]" disabled={updateEvent.isPending} onClick={() => updateEvent.mutate({ id: event.id, data: { featured: event.featured, visibility: event.visibility, archived: false } }, { onSuccess: invalidateAdmin, onError: (error) => setActionError(errMsg(error)) })}><RotateCcw className="h-4 w-4" /></button> : <>
                    <button type="button" aria-label={event.featured ? 'Remove featured status' : 'Feature event'} title={event.featured ? 'Remove featured status' : 'Feature event'} data-testid={`button-feature-event-${event.id}`} className={`grid h-8 w-8 place-items-center rounded-md border ${event.featured ? 'border-[#75602d] bg-[#302814] text-[#e4d58d]' : 'border-[#294332] text-[#7e9a88] hover:text-[#e4d58d]'}`} disabled={updateEvent.isPending || deleteEvent.isPending} onClick={() => updateEvent.mutate({ id: event.id, data: { featured: !event.featured, visibility: event.visibility } }, { onSuccess: invalidateAdmin, onError: (error) => setActionError(errMsg(error)) })}><Star className="h-4 w-4" fill={event.featured ? 'currentColor' : 'none'} /></button>
                    <button type="button" aria-label={event.visibility === 'published' ? 'Hide event' : 'Publish event'} title={event.visibility === 'published' ? 'Hide event' : 'Publish event'} data-testid={`button-toggle-event-${event.id}`} className="grid h-8 w-8 place-items-center rounded-md border border-[#294332] text-[#9ab1a0] hover:text-[#e7efe9]" disabled={updateEvent.isPending || deleteEvent.isPending} onClick={() => updateEvent.mutate({ id: event.id, data: { featured: event.featured, visibility: event.visibility === 'published' ? 'hidden' : 'published' } }, { onSuccess: invalidateAdmin, onError: (error) => setActionError(errMsg(error)) })}>{event.visibility === 'published' ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                    <button type="button" aria-label={`Delete ${event.title}`} title="Delete event" data-testid={`button-delete-event-${event.id}`} className="grid h-8 w-8 place-items-center rounded-md border border-[#61382f] text-[#e5a79d] hover:bg-[#291c18]" disabled={updateEvent.isPending || deleteEvent.isPending} onClick={() => handleDeleteEvent(event)}><Trash2 className="h-4 w-4" /></button>
                  </>}
                </div>
              </div>)}
            </div> : <div className="rounded-xl border border-[#1b2b21] bg-[#101c15] px-6 py-9 text-center text-xs text-[#7e9a88]">No events are available to manage.</div>}
          </section>}

          {activeSection === 'homepage' && <section id="admin-panel-homepage" role="tabpanel" aria-labelledby="admin-tab-homepage" className="scroll-mt-5">
            <div className="mb-3"><div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Site management</div><h2 id="admin-homepage-heading" className="mt-1 text-[18px] font-bold">Homepage content</h2></div>
            {content.isError ? <ErrorState message="Homepage content could not be loaded." onRetry={() => void content.refetch()} /> : <form onSubmit={saveContent} className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5" data-testid="form-homepage-content">
              {content.isLoading ? <div className="space-y-4"><Sk className="h-10" /><Sk className="h-10" /><Sk className="h-24" /></div> : <>
                <div className="grid gap-4 md:grid-cols-2">
                  <div><label htmlFor="cms-title" className="vt-label">Homepage title</label><input id="cms-title" data-testid="input-homepage-title" maxLength={140} className="vt-input" {...form.register('title', { required: true })} /></div>
                  <div><label htmlFor="cms-announcement" className="vt-label">Announcement <span className="normal-case tracking-normal">(optional)</span></label><input id="cms-announcement" data-testid="input-homepage-announcement" maxLength={240} className="vt-input" {...form.register('announcement')} /></div>
                  <div className="md:col-span-2"><label htmlFor="cms-subtitle" className="vt-label">Subtitle</label><textarea id="cms-subtitle" data-testid="input-homepage-subtitle" rows={2} maxLength={500} className="vt-input" {...form.register('subtitle', { required: true })} /></div>
                  <div className="md:col-span-2"><label htmlFor="cms-about" className="vt-label">About Viticket</label><textarea id="cms-about" data-testid="input-homepage-about" rows={4} maxLength={1200} className="vt-input" {...form.register('about')} /></div>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#1b2b21] pt-4"><p className="text-[10px] text-[#7e9a88]">Updates are published to the public homepage.</p><button className="vt-btn vt-primary h-9 text-xs" disabled={updateContent.isPending || !form.formState.isDirty} data-testid="button-save-homepage"><Save className="h-4 w-4" />{updateContent.isPending ? 'Publishing…' : 'Save homepage'}</button></div>
              </>}
            </form>}
          </section>}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#17251d] pt-4 text-[10px] text-[#62786a]"><span>ViTicket platform administration</span>{unlocked && <button type="button" onClick={() => void handleLock()} className="inline-flex items-center gap-1.5 hover:text-[#c8d8cd]" data-testid="button-lock-admin-footer"><LockKeyhole className="h-3 w-3" />Lock workspace</button>}</div>
        </>}
      </div>
    </main>
    <EventFormSheet
      open={eventFormOpen}
      onOpenChange={(open) => {
        setEventFormOpen(open);
        if (!open) setEditingEvent(null);
      }}
      event={editingEvent}
      adminMode
    />
  </div>;
}

function ApplicationReview({ app, onReview, busy }: { app: import('@workspace/api-client-react').AdminOrganizerApplication; onReview: (status: 'approved' | 'rejected', note: string | null) => Promise<void>; busy: boolean }) {
  const [note, setNote] = useState(app.adminNote ?? '');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const feeCleared = app.feeStatus === 'paid' || app.feeStatus === 'waived';
  const canReview = app.status === 'pending_review' && feeCleared;
  const submit = async (status: 'approved' | 'rejected') => {
    setWorking(true); setError('');
    try { await onReview(status, note.trim() || null); } catch (e) { setError(errMsg(e)); } finally { setWorking(false); }
  };
  if (!feeCleared) return <article className="vt-surface p-4 md:p-5">
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-lg">{app.applicantName}</h3><Status value={app.status} /><Status value={app.feeStatus} /></div>
    <p className="mt-3 rounded-lg border border-[#5b5130] bg-[#2a2718] px-3 py-2.5 text-sm text-[#e4d58d]">Application details are locked until the UGX 50,000 organizer activation fee is paid to Viticket. NIN, phone numbers and identity documents are hidden.</p>
    <div className="mt-2 text-xs text-[#7E9A88]">{app.email} · Submitted {stamp(app.submittedAt)}</div>
  </article>;
  return <article className="vt-surface p-4 md:p-5">
    <div className="flex flex-col lg:flex-row lg:items-start gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-lg">{app.applicantName}</h3><Status value={app.status} /><Status value={app.feeStatus} /></div>
        <div className="mt-2 grid sm:grid-cols-2 gap-x-5 gap-y-1 text-xs text-[#a9bdb0]">
          <span>{app.email}</span><span>NIN <strong className="font-mono text-[#e7efe9]">{app.nin}</strong></span>
          <span>{app.phonePrimary}</span><span>{app.phoneSecondary}</span><span>Submitted {stamp(app.submittedAt)}</span><span>Fee {money(app.feeAmount)}</span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 max-w-xl">
          {([['idFront', 'ID front'], ['idBack', 'ID back'], ['organizerPhoto', 'Applicant photo']] as const).map(([endpoint, label]) => <a key={endpoint} href={`/api/admin/organizer-applications/${encodeURIComponent(app.id)}/documents/${endpoint}`} target="_blank" rel="noreferrer" className="block group">
            <div className="aspect-[4/3] rounded-md overflow-hidden border border-[#294332] bg-[#0b1410]"><img className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300" src={`/api/admin/organizer-applications/${encodeURIComponent(app.id)}/documents/${endpoint}`} alt={label} loading="lazy" /></div><span className="block mt-1.5 text-[10px] uppercase tracking-wider text-[#7E9A88]">{label}</span>
          </a>)}
        </div>
      </div>
      <div className="w-full lg:w-[280px] shrink-0">
        <label className="vt-label" htmlFor={`admin-note-${app.id}`}>Review note</label><textarea id={`admin-note-${app.id}`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={3} className="vt-input text-xs" placeholder="Add a note for the applicant" />
        {app.adminNote && <p className="text-[11px] text-[#7E9A88] mt-1">Current note: {app.adminNote}</p>}
        {error && <p role="alert" className="text-xs text-[#f0a89c] mt-2">{error}</p>}
        {canReview ? <div className="grid grid-cols-2 gap-2 mt-3"><button type="button" disabled={busy || working} onClick={() => void submit('approved')} className="vt-btn vt-primary h-10 px-2"><ShieldCheck className="w-4 h-4" />Approve</button><button type="button" disabled={busy || working} onClick={() => void submit('rejected')} className="vt-btn vt-danger h-10 px-2"><LogOut className="w-4 h-4" />Decline</button></div> : <p className="text-xs text-[#7E9A88] mt-3">This application is no longer awaiting review.</p>}
      </div>
    </div>
  </article>;
}
