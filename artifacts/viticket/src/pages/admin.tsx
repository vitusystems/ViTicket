import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight, Eye, EyeOff, FileCheck2, Globe2, LayoutDashboard, LockKeyhole,
  LogOut, Save, ShieldCheck, Star, UnlockKeyhole, Users, Wallet,
} from 'lucide-react';
import {
  getGetAdminOverviewQueryKey, getGetAdminSessionQueryKey, getGetAdminSiteContentQueryKey,
  getGetSiteContentQueryKey, getListAdminEventsQueryKey, getListAdminOrganizerApplicationsQueryKey,
  useGetAccount, useGetAdminOverview, useGetAdminSession, useGetAdminSiteContent,
  useListAdminEvents, useListAdminOrganizerApplications, useLockAdminDashboard,
  useReviewAdminOrganizerApplication, useUnlockAdminDashboard, useUpdateAdminEvent,
  useUpdateAdminSiteContent,
} from '@workspace/api-client-react';
import { useForm } from 'react-hook-form';
import type { SiteContent } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';
import { errMsg, usePageMeta } from '@/lib/viticket';

const money = (n: number) => `UGX ${new Intl.NumberFormat('en-UG').format(n)}`;
const stamp = (value: string) => new Intl.DateTimeFormat('en-UG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const clearAdminData = (client: QueryClient) => {
  client.removeQueries({ queryKey: getGetAdminOverviewQueryKey() });
  client.removeQueries({ queryKey: getGetAdminSiteContentQueryKey() });
  client.removeQueries({ queryKey: getListAdminEventsQueryKey() });
  client.removeQueries({ queryKey: getListAdminOrganizerApplicationsQueryKey() });
};

function Metric({ label, value, icon: Icon, note }: { label: string; value: string; icon: typeof Users; note?: string }) {
  return <article className="vt-surface p-5 md:p-6 min-h-[128px] flex flex-col justify-between">
    <div className="flex items-center justify-between"><span className="vt-label !mb-0">{label}</span><Icon className="w-4 h-4 text-[#22C35D]" /></div>
    <div><div className="text-2xl md:text-[1.8rem] font-bold tracking-tight tabular-nums">{value}</div>{note && <div className="text-xs text-[#7E9A88] mt-1">{note}</div>}</div>
  </article>;
}

function Status({ value }: { value: string }) {
  const tone = value === 'approved' || value === 'paid' || value === 'published'
    ? 'border-[#2b6840] bg-[#173322] text-[#8ee0a5]'
    : value === 'rejected' || value === 'hidden'
      ? 'border-[#5a3731] bg-[#2b1c19] text-[#e5a79d]'
      : 'border-[#5b5130] bg-[#2a2718] text-[#e4d58d]';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${tone}`}>{value.replace('_', ' ')}</span>;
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
  const review = useReviewAdminOrganizerApplication();
  const [password, setPassword] = useState('');
  const [actionError, setActionError] = useState('');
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

  return <div className="min-h-[85dvh]">
    <div className="border-b border-[#1a2b21] bg-[#0d1912]">
      <div className="mx-auto max-w-7xl px-4 md:px-8 py-7 md:py-10 flex flex-col md:flex-row md:items-end gap-5 justify-between">
        <div><div className="vt-eyebrow flex items-center gap-2"><LayoutDashboard className="w-3.5 h-3.5" /> Viticket / Control room</div><h1 className="mt-3 text-3xl md:text-4xl font-extrabold tracking-[-.04em]">Platform overview</h1><p className="mt-2 text-sm text-[#7E9A88]">A clear view of the marketplace, organizers and public experience.</p></div>
        <div className="flex flex-wrap gap-2"><a href={import.meta.env.BASE_URL || '/'} target="_blank" rel="noopener noreferrer" className="vt-btn vt-ghost"><Globe2 className="w-4 h-4" />View site <ArrowUpRight className="w-3.5 h-3.5" /></a>{unlocked && <button className="vt-btn vt-ghost" onClick={handleLock} disabled={lock.isPending}><LockKeyhole className="w-4 h-4" />{lock.isPending ? 'Locking…' : 'Lock dashboard'}</button>}</div>
      </div>
    </div>
    <div className="mx-auto max-w-7xl px-4 md:px-8 py-7 md:py-9">
      {actionError && <div role="alert" className="mb-5 rounded-lg border border-[#61382f] bg-[#291c18] px-4 py-3 text-sm text-[#f1b4a8]">{actionError}</div>}
      {!unlocked ? <section className="max-w-xl mx-auto my-10 vt-surface p-6 md:p-8">
        <div className="w-11 h-11 rounded-xl bg-[#1e3a24] border border-[#2b6840] grid place-items-center text-[#22C35D]"><LockKeyhole className="w-5 h-5" /></div>
        <div className="vt-eyebrow mt-5">Protected workspace</div><h2 className="text-2xl font-bold mt-2">Unlock the dashboard</h2><p className="mt-2 text-sm text-[#7E9A88]">Enter the admin dashboard password to load platform data and review sensitive applications.</p>
        <form onSubmit={handleUnlock} className="mt-6 space-y-3"><label className="vt-label" htmlFor="admin-password">Dashboard password</label><input id="admin-password" data-testid="input-admin-password" className="vt-input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /><button className="vt-btn vt-primary w-full" disabled={unlock.isPending}><UnlockKeyhole className="w-4 h-4" />{unlock.isPending ? 'Checking access…' : 'Unlock workspace'}</button></form>
      </section> : <>
        {overview.isError && <div className="mb-5"><ErrorState message="Overview metrics are unavailable." onRetry={() => void overview.refetch()} /></div>}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          {overview.isLoading || !overview.data ? Array.from({ length: 4 }, (_, i) => <Sk key={i} className="h-32 rounded-xl" />) : <>
            <Metric label="Events" value={String(overview.data.eventCount)} icon={Globe2} note={`${overview.data.publishedEventCount} published`} />
            <Metric label="Organizers" value={String(overview.data.organizerCount)} icon={Users} note={`${overview.data.pendingApplicationCount} applications to review`} />
            <Metric label="Paid tickets" value={new Intl.NumberFormat('en-UG').format(overview.data.paidTicketCount)} icon={FileCheck2} />
            <Metric label="Ticket sales (gross)" value={money(overview.data.ticketRevenue)} icon={Wallet} note={`${money(overview.data.serviceFees)} Viticket system fees`} />
          </>}
        </section>

        <section id="applications" className="mt-8 md:mt-10 scroll-mt-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4"><div><div className="vt-eyebrow">Trust & safety</div><h2 className="text-xl md:text-2xl font-bold mt-1">Organizer applications</h2></div><span className="text-xs text-[#7E9A88]">National ID images are protected and visible only while unlocked.</span></div>
          {applications.isError ? <ErrorState message="Applications could not be loaded." onRetry={() => void applications.refetch()} /> : applications.isLoading ? <div className="vt-surface p-5 space-y-3">{Array.from({ length: 3 }, (_, i) => <Sk key={i} className="h-16" />)}</div> : applications.data?.length ? <div className="space-y-3">
            {applications.data.map((app) => <ApplicationReview key={app.id} app={app} onReview={async (status, adminNote) => { await review.mutateAsync({ id: app.id, data: { status, adminNote } }); invalidateAdmin(); }} busy={review.isPending} />)}
          </div> : <div className="vt-surface px-6 py-10 text-center"><FileCheck2 className="mx-auto w-7 h-7 text-[#52735e]" /><h3 className="mt-3 font-semibold">No applications in the queue</h3><p className="text-sm text-[#7E9A88] mt-1">New organizer submissions will appear here.</p></div>}
        </section>

        <section id="events" className="mt-9 md:mt-12 scroll-mt-24">
          <div className="mb-4"><div className="vt-eyebrow">Marketplace</div><h2 className="text-xl md:text-2xl font-bold mt-1">Public events</h2></div>
          {events.isError ? <ErrorState message="The event list could not be loaded." onRetry={() => void events.refetch()} /> : events.isLoading ? <div className="vt-surface p-5 space-y-3">{Array.from({ length: 4 }, (_, i) => <Sk key={i} className="h-14" />)}</div> : events.data?.length ? <div className="vt-surface overflow-hidden">
            <div className="hidden md:grid grid-cols-[minmax(0,1.6fr)_1fr_130px_120px] gap-4 border-b border-[#1a2b21] px-5 py-3 text-[10px] uppercase tracking-[.15em] text-[#7E9A88]"><span>Event</span><span>Organizer</span><span>Visibility</span><span>Controls</span></div>
            {events.data.map((event) => <div key={event.id} className="grid md:grid-cols-[minmax(0,1.6fr)_1fr_130px_120px] gap-3 md:gap-4 items-center px-4 md:px-5 py-4 border-b last:border-b-0 border-[#1a2b21]">
              <div className="min-w-0"><div className="font-semibold truncate">{event.title}</div><div className="text-xs text-[#7E9A88] mt-1">{event.city} · {stamp(event.startsAt)}</div></div><div className="text-xs text-[#9ab1a0] truncate">Owner {event.ownerId}</div><div><Status value={event.visibility} /></div>
              <div className="flex items-center gap-2"><button type="button" aria-label={event.featured ? 'Remove featured status' : 'Feature event'} title={event.featured ? 'Remove featured status' : 'Feature event'} className={`grid w-9 h-9 place-items-center rounded-md border ${event.featured ? 'border-[#75602d] bg-[#302814] text-[#e4d58d]' : 'border-[#294332] text-[#7E9A88] hover:text-[#e4d58d]'}`} disabled={updateEvent.isPending} onClick={() => updateEvent.mutate({ id: event.id, data: { featured: !event.featured, visibility: event.visibility } }, { onSuccess: invalidateAdmin, onError: (error) => setActionError(errMsg(error)) })}><Star className="w-4 h-4" fill={event.featured ? 'currentColor' : 'none'} /></button>
                <button type="button" aria-label={event.visibility === 'published' ? 'Hide event' : 'Publish event'} title={event.visibility === 'published' ? 'Hide event' : 'Publish event'} className="grid w-9 h-9 place-items-center rounded-md border border-[#294332] text-[#9ab1a0] hover:text-[#e7efe9]" disabled={updateEvent.isPending} onClick={() => updateEvent.mutate({ id: event.id, data: { featured: event.featured, visibility: event.visibility === 'published' ? 'hidden' : 'published' } }, { onSuccess: invalidateAdmin, onError: (error) => setActionError(errMsg(error)) })}>{event.visibility === 'published' ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div>
            </div>)}
          </div> : <div className="vt-surface px-6 py-10 text-center text-sm text-[#7E9A88]">No events are available to manage.</div>}
        </section>

        <section id="homepage" className="mt-9 md:mt-12 scroll-mt-24">
          <div className="mb-4"><div className="vt-eyebrow">Editorial</div><h2 className="text-xl md:text-2xl font-bold mt-1">Homepage content</h2></div>
          {content.isError ? <ErrorState message="Homepage content could not be loaded." onRetry={() => void content.refetch()} /> : <form onSubmit={saveContent} className="vt-surface p-5 md:p-7">
            {content.isLoading ? <div className="space-y-4"><Sk className="h-10" /><Sk className="h-10" /><Sk className="h-24" /></div> : <>
              <div className="grid md:grid-cols-2 gap-4">
                <div><label htmlFor="cms-title" className="vt-label">Homepage title</label><input id="cms-title" maxLength={140} className="vt-input" {...form.register('title', { required: true })} /></div>
                <div><label htmlFor="cms-announcement" className="vt-label">Announcement <span className="normal-case tracking-normal">(optional)</span></label><input id="cms-announcement" maxLength={240} className="vt-input" {...form.register('announcement')} /></div>
                <div className="md:col-span-2"><label htmlFor="cms-subtitle" className="vt-label">Subtitle</label><textarea id="cms-subtitle" rows={2} maxLength={500} className="vt-input" {...form.register('subtitle', { required: true })} /></div>
                <div className="md:col-span-2"><label htmlFor="cms-about" className="vt-label">About Viticket</label><textarea id="cms-about" rows={4} maxLength={1200} className="vt-input" {...form.register('about')} /></div>
              </div>
              <div className="mt-5 flex items-center justify-between gap-4"><p className="text-xs text-[#7E9A88]">Updates are published to the public homepage.</p><button className="vt-btn vt-primary" disabled={updateContent.isPending || !form.formState.isDirty}><Save className="w-4 h-4" />{updateContent.isPending ? 'Publishing…' : 'Save homepage'}</button></div>
            </>}
          </form>}
        </section>
        <div className="mt-8 flex flex-wrap gap-2"><a href="#applications" className="vt-chip"><FileCheck2 className="w-3.5 h-3.5" />Applications</a><a href="#events" className="vt-chip"><Globe2 className="w-3.5 h-3.5" />Events</a><a href="#homepage" className="vt-chip"><Save className="w-3.5 h-3.5" />Homepage</a><Link href="/" className="vt-chip">Public site</Link></div>
      </>}
    </div>
  </div>;
}

function ApplicationReview({ app, onReview, busy }: { app: import('@workspace/api-client-react').AdminOrganizerApplication; onReview: (status: 'approved' | 'rejected', note: string | null) => Promise<void>; busy: boolean }) {
  const [note, setNote] = useState(app.adminNote ?? '');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const canReview = app.status === 'pending_review' && app.feeStatus === 'paid';
  const submit = async (status: 'approved' | 'rejected') => {
    setWorking(true); setError('');
    try { await onReview(status, note.trim() || null); } catch (e) { setError(errMsg(e)); } finally { setWorking(false); }
  };
  if (app.feeStatus !== 'paid') return <article className="vt-surface p-4 md:p-5">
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
