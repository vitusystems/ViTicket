import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { useClerk, useUser } from '@clerk/react';
import { AlertTriangle, Building2, CalendarPlus, CheckCircle2, Clock3, FileImage, LogOut, Save, ScanLine, ShieldCheck, Ticket, Trash2, UploadCloud, UserRound, WalletCards } from 'lucide-react';
import { useCreateOrganizerApplicationUpload, useRequestAccountDeletion, useStartOrganizerApplicationPayment, useSubmitOrganizerApplication, useUpdateOrganizerProfile, getGetAccountQueryKey, getListEventsQueryKey } from '@workspace/api-client-react';
import type { OrganizerApplicationInput, OrganizerProfileInput } from '@workspace/api-client-react';
import { PageHeader } from '@/components/layout';
import { useAccountState } from '@/lib/auth';
import { errMsg, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';
import { PushSettings } from '@/components/push-settings';
import { useForm } from 'react-hook-form';
import { useEffect, useState } from 'react';
import { Form } from '@/components/ui/form';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

export default function AccountPage() {
  usePageMeta('Account', 'Your viticket account and roles.');
  const { account } = useAccountState();
  const { user } = useUser();
  const { signOut } = useClerk();
  const qc = useQueryClient();
  const { toast } = useToast();
  const accountDeletionRequest = useRequestAccountDeletion();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const a = account.data;
  const email = user?.primaryEmailAddress?.emailAddress;

  if (!a) return <div className="mx-auto max-w-4xl px-4 md:px-8 pt-12"><div className="vt-surface p-8 animate-pulse"><div className="h-7 w-48 rounded bg-[#1a2b21]" /><div className="h-24 mt-6 rounded bg-[#1a2b21]" /></div></div>;

  const requestAccountDeletion = async () => {
    setDeleteError('');
    try {
      const request = await accountDeletionRequest.mutateAsync({ data: { confirmation: 'DELETE' } });
      qc.setQueryData(getGetAccountQueryKey(), (old: typeof a | undefined) => old ? { ...old, deletionRequest: request } : old);
      await qc.invalidateQueries({ queryKey: getGetAccountQueryKey() });
      setShowDeleteConfirm(false);
      setDeleteConfirmation('');
    } catch (error) {
      setDeleteError(errMsg(error, 'Your deletion request could not be submitted. Your account and tickets were not removed.'));
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Account" title={user?.firstName ? `Hi, ${user.firstName}` : 'Your account'} sub={email ? `Signed in as ${email}.` : undefined} />

      <div className="grid md:grid-cols-[1.2fr_1fr] gap-5 mt-10">
        <section className={`vt-surface p-6 vt-rise ${a.role === 'organizer' ? 'bg-[#1E3A24] border-[#2a4d33]' : ''}`}>
          <div className="vt-label">Role</div>
          <div className="text-2xl font-extrabold tracking-tight mt-2 capitalize" data-testid="text-role">{a.role}</div>
          {a.role === 'organizer' ? (
            <>
              <p className="text-sm text-[#cfe0d4] mt-3 leading-relaxed">You can create events and manage only the events you own: edits, guest list, door team and check-in. You cannot touch anyone else's events.</p>
              <div className="flex flex-wrap gap-2 mt-5">
                <Link href="/organizer" className="vt-btn vt-primary" data-testid="link-dashboard"><CalendarPlus className="w-4 h-4" />Organizer dashboard</Link>
                <Link href="/organizer/gates" className="vt-btn vt-ghost" data-testid="link-gates">Door team</Link>
                <Link href="/organizer/team" className="vt-btn vt-ghost">Event team</Link>
                <Link href="/organizer/payouts" className="vt-btn vt-ghost">Settlements</Link>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-[#7E9A88] mt-3 leading-relaxed">Apply to organize on Viticket. We verify your Ugandan identity and contact details before enabling event tools.</p>
              <OrganizerApplication account={a} email={email ?? ''} />
            </>
          )}
        </section>

        <section className="vt-surface p-6 vt-rise" style={{ animationDelay: '80ms' }}>
          <div className="vt-label">Door assignments</div>
          {a.assignments.length === 0 ? (
            <p className="text-sm text-[#7E9A88] mt-3 leading-relaxed">None. An organizer can add your sign-in email to a gate for one of their events.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#1a2b21]">
              {a.assignments.map((g) => (
                <li key={g.id} className="py-2.5 text-sm" data-testid={`row-assignment-${g.id}`}>
                  <div className="font-semibold truncate">{g.eventTitle}</div>
                  <div className="text-xs text-[#7E9A88]">{g.gate}</div>
                </li>
              ))}
            </ul>
          )}
          {(a.assignments.length > 0 || a.teamAssignments.some(t => t.role === 'box_office') || a.role === 'organizer') && (
            <Link href="/check-in" className="vt-btn vt-ghost mt-4" data-testid="link-check-in"><ScanLine className="w-4 h-4" />Open door check-in</Link>
          )}
        </section>
      </div>

      {a.role === 'organizer' && <OrganizerAccountSettings user={user} profile={a.organizerProfile} />}

      {a.teamAssignments.length > 0 && <section className="vt-surface p-6 mt-5">
        <div className="vt-label">Event team access</div>
        <ul className="mt-2 divide-y divide-[#1a2b21]">
          {a.teamAssignments.map(item => <li key={item.id} className="py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1"><div className="font-semibold text-sm">{item.eventTitle}</div><div className="text-xs text-[#7E9A88] capitalize">{item.role.replace('_', ' ')}{item.gate ? ` · ${item.gate}` : ''}</div></div>
            {item.role === 'event_manager' && <Link className="vt-btn vt-ghost h-9 px-3" href={`/organizer/attendees?eventId=${encodeURIComponent(item.eventId)}`}>Guest list</Link>}
            {item.role === 'finance' && <Link className="vt-btn vt-ghost h-9 px-3" href={`/organizer/finance?eventId=${encodeURIComponent(item.eventId)}`}>View finances</Link>}
          </li>)}
        </ul>
      </section>}

      <Link href="/tickets" className="vt-chip mt-6 inline-flex" data-testid="link-tickets"><Ticket className="w-4 h-4" />My tickets</Link>
      <PushSettings />

      <section className="mt-10 rounded-xl border border-[#7a3d37] bg-[#241715] p-5 md:p-6" data-testid="panel-danger-zone">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#f0857a]" />
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-[.16em] text-[#f0857a]">Danger zone</div>
            <h2 className="mt-1 text-lg font-bold text-[#f3d4cf]">Request account deletion</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#d5b6b0]">
              An administrator must review your request before deletion. If completed, this permanently removes your account, tickets, events you own and tickets for those events, organizer application and payout records, and push subscriptions. It cannot be undone. No refund or payout is issued automatically; unresolved payments or held ticket proceeds must be resolved first.
            </p>
            {a.deletionRequest ? (
              <div className="mt-4 rounded-lg border border-[#5b5130] bg-[#2a2718] p-4 text-sm text-[#e4d58d]" role="status" data-testid="status-account-deletion-request">
                <div className="font-semibold">Deletion request awaiting admin review</div>
                <p className="mt-1 text-xs text-[#c7b978]">
                  Submitted {new Date(a.deletionRequest.requestedAt).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Kampala' })}. Your account and tickets remain available until an administrator completes the request.
                </p>
              </div>
            ) : !showDeleteConfirm ? (
              <button type="button" className="vt-btn vt-danger mt-4" onClick={() => setShowDeleteConfirm(true)} data-testid="button-start-delete-account">
                <Trash2 className="h-4 w-4" />Request deletion
              </button>
            ) : (
              <div className="mt-4 rounded-lg border border-[#7a3d37] bg-[#170f0e] p-4">
                <label htmlFor="delete-account-confirmation" className="vt-label text-[#e8c2bc]">Type DELETE to submit your request</label>
                <input
                  id="delete-account-confirmation"
                  className="vt-input mt-2 border-[#7a3d37] focus:border-[#f0857a]"
                  value={deleteConfirmation}
                  onChange={(event) => setDeleteConfirmation(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  data-testid="input-delete-confirmation"
                />
                {deleteError && <p className="mt-3 text-sm text-[#f3a69c]" role="alert">{deleteError}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="vt-btn vt-danger"
                    disabled={deleteConfirmation !== 'DELETE' || accountDeletionRequest.isPending}
                    onClick={() => void requestAccountDeletion()}
                    data-testid="button-confirm-delete-account"
                  >
                    <Trash2 className="h-4 w-4" />{accountDeletionRequest.isPending ? 'Submitting request…' : 'Submit deletion request'}
                  </button>
                  <button
                    type="button"
                    className="vt-btn vt-ghost"
                    disabled={accountDeletionRequest.isPending}
                    onClick={() => { setShowDeleteConfirm(false); setDeleteConfirmation(''); setDeleteError(''); }}
                    data-testid="button-cancel-delete-account"
                  >Cancel</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="vt-surface mt-4 mb-10 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
        <div>
          <h2 className="font-bold">Sign out</h2>
          <p className="mt-1 text-sm text-[#7E9A88]">End your Viticket session on this device.</p>
        </div>
        <button type="button" className="vt-btn vt-ghost" onClick={() => signOut({ redirectUrl: basePath || '/' })} data-testid="button-sign-out">
          <LogOut className="h-4 w-4" />Sign out
        </button>
      </section>
    </div>
  );
}

function OrganizerAccountSettings({
  user,
  profile,
}: {
  user: ReturnType<typeof useUser>['user'];
  profile: NonNullable<ReturnType<typeof useAccountState>['account']['data']>['organizerProfile'];
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const updateOrganizerProfile = useUpdateOrganizerProfile();
  const [accountError, setAccountError] = useState('');
  const [profileError, setProfileError] = useState('');
  const profileDisplayName = profile?.displayName ?? [user?.firstName, user?.lastName].filter(Boolean).join(' ');
  const accountForm = useForm({ defaultValues: { firstName: user?.firstName ?? '', lastName: user?.lastName ?? '' } });
  const organizerForm = useForm<OrganizerProfileInput>({
    defaultValues: {
      displayName: profileDisplayName,
      description: profile?.description ?? '',
      website: profile?.website ?? null,
    },
  });

  useEffect(() => {
    accountForm.reset({ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '' });
  }, [accountForm.reset, user?.id, user?.firstName, user?.lastName]);

  useEffect(() => {
    organizerForm.reset({
      displayName: profileDisplayName,
      description: profile?.description ?? '',
      website: profile?.website ?? null,
    });
  }, [organizerForm.reset, profileDisplayName, profile?.description, profile?.website, profile?.updatedAt]);

  const saveAccount = accountForm.handleSubmit(async values => {
    if (!user) return;
    setAccountError('');
    try {
      await user.update({ firstName: values.firstName.trim(), lastName: values.lastName.trim() });
      await user.reload();
      toast({ title: 'Account profile saved' });
    } catch (error) {
      setAccountError(errMsg(error, 'Your account name could not be updated. Your verified sign-in details were not changed.'));
    }
  });

  const saveOrganizerProfile = organizerForm.handleSubmit(async values => {
    setProfileError('');
    try {
      const saved = await updateOrganizerProfile.mutateAsync({
        data: {
          displayName: values.displayName.trim(),
          description: values.description.trim(),
          website: values.website?.trim() || null,
        },
      });
      await qc.invalidateQueries({ queryKey: getGetAccountQueryKey() });
      await qc.invalidateQueries({ queryKey: getListEventsQueryKey() });
      organizerForm.reset(saved);
      toast({ title: 'Organizer profile saved' });
    } catch (error) {
      setProfileError(errMsg(error, 'Your organizer profile could not be saved.'));
    }
  });

  return (
    <section className="vt-surface mt-5 p-5 md:p-6" data-testid="panel-organizer-account-settings">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#1e3a24] text-[#22C35D]"><UserRound className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="vt-label">Your account</div>
          <h2 className="mt-1 text-lg font-bold">Profile details</h2>
          <p className="mt-1 text-sm text-[#7E9A88]">Update your account name. Your sign-in email remains verified and unchanged here.</p>
          <Form {...accountForm}>
            <form onSubmit={saveAccount} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="organizer-account-first-name" className="vt-label">First name</label>
                <input id="organizer-account-first-name" className="vt-input mt-1" required maxLength={100} {...accountForm.register('firstName', { required: true, maxLength: 100 })} data-testid="input-organizer-first-name" />
              </div>
              <div>
                <label htmlFor="organizer-account-last-name" className="vt-label">Last name</label>
                <input id="organizer-account-last-name" className="vt-input mt-1" required maxLength={100} {...accountForm.register('lastName', { required: true, maxLength: 100 })} data-testid="input-organizer-last-name" />
              </div>
              {accountError && <p className="text-sm text-[#f0a89c] sm:col-span-2" role="alert">{accountError}</p>}
              <div className="sm:col-span-2">
                <button type="submit" className="vt-btn vt-ghost" disabled={accountForm.formState.isSubmitting} data-testid="button-save-account-name">
                  <Save className="h-4 w-4" />{accountForm.formState.isSubmitting ? 'Saving…' : 'Save account name'}
                </button>
              </div>
            </form>
          </Form>
        </div>
      </div>

      <div className="my-6 border-t border-[#1a2b21]" />

      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#1e3a24] text-[#22C35D]"><Building2 className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="vt-label">Organizer account</div>
          <h2 className="mt-1 text-lg font-bold">Organizer profile</h2>
          <p className="mt-1 text-sm text-[#7E9A88]">Your organizer name appears in the “Presented by” line on your public event pages. Identity documents and the verified activation-fee phone are protected from edits here.</p>
          <Form {...organizerForm}>
            <form onSubmit={saveOrganizerProfile} className="mt-4 space-y-3">
              <div>
                <label htmlFor="organizer-profile-name" className="vt-label">Organizer name</label>
                <input id="organizer-profile-name" className="vt-input mt-1" required minLength={2} maxLength={80} {...organizerForm.register('displayName', { required: true, minLength: 2, maxLength: 80 })} data-testid="input-organizer-profile-name" />
              </div>
              <div>
                <label htmlFor="organizer-profile-description" className="vt-label">About your organization</label>
                <textarea id="organizer-profile-description" className="vt-input mt-1 min-h-24 resize-y" maxLength={500} {...organizerForm.register('description', { maxLength: 500 })} data-testid="input-organizer-profile-description" />
              </div>
              <div>
                <label htmlFor="organizer-profile-website" className="vt-label">Website</label>
                <input id="organizer-profile-website" className="vt-input mt-1" type="url" maxLength={300} placeholder="https://example.com" {...organizerForm.register('website')} data-testid="input-organizer-profile-website" />
              </div>
              {profileError && <p className="text-sm text-[#f0a89c]" role="alert">{profileError}</p>}
              <button type="submit" className="vt-btn vt-primary" disabled={updateOrganizerProfile.isPending} data-testid="button-save-organizer-profile">
                <Save className="h-4 w-4" />{updateOrganizerProfile.isPending ? 'Saving…' : 'Save organizer profile'}
              </button>
            </form>
          </Form>
        </div>
      </div>

      <p className="mt-5 border-t border-[#1a2b21] pt-4 text-xs leading-relaxed text-[#7E9A88]">
        Your NIN, identity documents, and verified activation-fee number stay unchanged. The same approved number is used for both manual and automatic withdrawals. <Link href="/organizer/payouts" className="text-[#22C35D] underline underline-offset-2">View payouts</Link>
      </p>
    </section>
  );
}

function OrganizerApplication({ account, email }: { account: NonNullable<ReturnType<typeof useAccountState>['account']['data']>; email: string }) {
  const qc = useQueryClient();
  const form = useForm<OrganizerApplicationInput>({
    defaultValues: { nin: '', phonePrimary: '', phoneSecondary: '', idFrontPath: '', idBackPath: '', organizerPhotoPath: '' },
  });
  const upload = useCreateOrganizerApplicationUpload();
  const submit = useSubmitOrganizerApplication();
  const startPayment = useStartOrganizerApplicationPayment();
  const [files, setFiles] = useState<{ idFront?: File; idBack?: File; organizerPhoto?: File }>({});
  const [failure, setFailure] = useState('');
  const [paymentMessage, setPaymentMessage] = useState('');
  const app = account.organizerApplication;
  const busy = upload.isPending || submit.isPending;
  useEffect(() => {
    if (!paymentMessage || app?.feeStatus === 'paid' || app?.status !== 'pending_payment') return;
    const timer = window.setInterval(() => { void qc.invalidateQueries({ queryKey: getGetAccountQueryKey() }); }, 10_000);
    return () => window.clearInterval(timer);
  }, [app?.feeStatus, app?.status, paymentMessage, qc]);
  const normPhone = (value: string) => value.replace(/[^\d]/g, '').replace(/^0/, '256');
  const validUgPhone = (value: string) => /^(?:\+?256|0)(?:7[0-9]|3[0-9])\d{7}$/.test(value.replace(/[\s()-]/g, ''));
  const onFile = (key: 'idFront' | 'idBack' | 'organizerPhoto', file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFailure('Choose a JPG, PNG or WebP image for each document.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFailure('Each image must be 5 MB or smaller.');
      return;
    }
    setFailure('');
    setFiles((previous) => ({ ...previous, [key]: file }));
  };
  const uploadFile = async (file: File) => {
    const response = await upload.mutateAsync({ data: { name: file.name, size: file.size, contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp' } });
    const result = await fetch(response.uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
    if (!result.ok) throw new Error(`Image upload failed (${result.status}). Please try again.`);
    return response.objectPath;
  };
  const onSubmit = form.handleSubmit(async (values) => {
    setFailure('');
    setPaymentMessage('');
    const primary = normPhone(values.phonePrimary);
    const secondary = normPhone(values.phoneSecondary);
    if (!validUgPhone(values.phonePrimary) || !validUgPhone(values.phoneSecondary)) {
      setFailure('Enter two active Ugandan mobile numbers, including the 0 or +256 country prefix.');
      return;
    }
    if (primary === secondary) {
      setFailure('Your primary and secondary phone numbers must be different.');
      return;
    }
    if (!files.idFront || !files.idBack || !files.organizerPhoto) {
      setFailure('Upload the front and back of your national ID and a clear organizer photo.');
      return;
    }
    try {
      const [idFrontPath, idBackPath, organizerPhotoPath] = await Promise.all([
        uploadFile(files.idFront), uploadFile(files.idBack), uploadFile(files.organizerPhoto),
      ]);
      const created = await submit.mutateAsync({ data: {
        nin: values.nin.trim().toUpperCase(), phonePrimary: values.phonePrimary.trim(),
        phoneSecondary: values.phoneSecondary.trim(), idFrontPath, idBackPath, organizerPhotoPath,
      } });
      qc.setQueryData(getGetAccountQueryKey(), (old: typeof account | undefined) => old ? { ...old, organizerApplication: created } : old);
      await qc.invalidateQueries({ queryKey: getGetAccountQueryKey() });
    } catch (error) { setFailure(errMsg(error)); }
  });
  const requestFee = async () => {
    setFailure('');
    setPaymentMessage('');
    try {
      const response = await startPayment.mutateAsync();
      setPaymentMessage(response.message);
      if (response.redirectUrl) window.location.assign(response.redirectUrl);
      if (response.status === 'processing') {
        await qc.invalidateQueries({ queryKey: getGetAccountQueryKey() });
      }
    } catch (error) { setFailure(errMsg(error)); }
  };

  if (app && app.status !== 'rejected') return <div className="mt-5 rounded-xl border border-[#31523b] bg-[#0d1912] p-4 md:p-5">
    <div className="flex items-start gap-3"><div className="w-9 h-9 shrink-0 rounded-lg bg-[#1e3a24] grid place-items-center text-[#22C35D]">{app.status === 'approved' ? <CheckCircle2 className="w-5 h-5" /> : <Clock3 className="w-5 h-5" />}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">Application status</h3><span className="vt-chip capitalize">{app.status.replace('_', ' ')}</span></div>
       <p className="text-xs text-[#9ab1a0] mt-1">Submitted {new Date(app.submittedAt).toLocaleDateString('en-UG', { dateStyle: 'long' })} · Organizer activation fee {app.feeStatus === 'waived' ? 'waived' : `UGX ${new Intl.NumberFormat('en-UG').format(app.feeAmount)} · ${app.feeStatus}`}</p>
      {app.adminNote && <p className="mt-3 text-sm text-[#d4e3d8] border-l-2 border-[#52735e] pl-3">{app.adminNote}</p>}
       {app.status === 'pending_payment' && <div className="mt-4 border-t border-[#1a2b21] pt-4"><div className="flex gap-2 text-sm"><WalletCards className="w-4 h-4 text-[#22C35D] mt-0.5 shrink-0" /><p className="text-[#c7d6cb]">One-time organizer activation fee <strong className="text-[#e7efe9]">UGX {new Intl.NumberFormat('en-UG').format(app.feeAmount)}</strong>, paid to Viticket. It is separate from the service fee applied to ticket sales.</p></div><button type="button" onClick={() => void requestFee()} disabled={startPayment.isPending} className="vt-btn vt-primary mt-4">{startPayment.isPending ? 'Requesting payment…' : 'Pay activation fee'}</button>{paymentMessage && <p role="status" className="text-xs text-[#a9c2af] mt-3">{paymentMessage}</p>}{failure && <p role="alert" className="text-xs text-[#f0a89c] mt-3">{failure}</p>}</div>}
       {app.status === 'pending_review' && <p className="mt-4 text-sm text-[#c7d6cb] border-t border-[#1a2b21] pt-4">{app.feeStatus === 'waived' ? 'The organizer activation fee was waived. Your application is now in review.' : 'Your application is in review. We will update this status when the verification is complete.'}</p>}
      {app.status === 'approved' && <Link href="/organizer" className="vt-btn vt-primary mt-4"><CalendarPlus className="w-4 h-4" />Open organizer tools</Link>}
    </div></div>
  </div>;

  return <div className="mt-5 rounded-xl border border-[#294332] bg-[#0d1912] p-4 md:p-5">
    <div className="flex items-start justify-between gap-4"><div><div className="vt-eyebrow">Organizer application</div><h3 className="font-bold mt-1">Verify your identity</h3><p className="text-xs text-[#7E9A88] mt-1">All fields are required. Details are reviewed before organizer access is enabled.</p></div><span className="hidden sm:grid w-10 h-10 rounded-lg bg-[#1e3a24] place-items-center text-[#22C35D]"><ShieldCheck className="w-5 h-5" /></span></div>
    {app?.status === 'rejected' && <div className="mt-4 rounded-lg border border-[#674039] bg-[#2b1c19] p-3" role="status"><div className="text-sm font-semibold text-[#f0b2a6]">Changes requested — resubmit your application</div><p className="text-xs leading-relaxed text-[#d3b4ae] mt-1">{app.adminNote || 'Your previous application was not approved. Review your details and submit a corrected application.'}</p></div>}
    <div className="mt-4 rounded-lg border border-[#64542b] bg-[#282316] p-3 text-sm text-[#e8d89c]"><strong>UGX 50,000 one-time organizer activation fee, paid to Viticket.</strong> Ticket sales use the service-fee rate set for your organizer account. Submit your details first; pay the activation fee in a separate step after submission.</div>
    <div className="mt-3 rounded-lg border border-[#294332] bg-[#111d17] px-3 py-2.5 text-xs leading-relaxed text-[#a9bdb0]">Privacy: your NIN and phone numbers are encrypted. National ID images are stored privately and can only be viewed by authorized Viticket administrators.</div>
    <Form {...form}><form onSubmit={onSubmit} className="mt-5 space-y-4">
      <div><label htmlFor="organizer-nin" className="vt-label">National Identification Number (NIN)</label><input id="organizer-nin" className="vt-input uppercase" maxLength={20} required {...form.register('nin', { required: true, minLength: 10, maxLength: 20 })} placeholder="Enter your NIN" /></div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label htmlFor="phone-primary" className="vt-label">Primary Ugandan phone</label><input id="phone-primary" className="vt-input" type="tel" required {...form.register('phonePrimary', { required: true })} placeholder="+256 7XX XXX XXX" /></div>
        <div><label htmlFor="phone-secondary" className="vt-label">Second active phone</label><input id="phone-secondary" className="vt-input" type="tel" required {...form.register('phoneSecondary', { required: true })} placeholder="07XX XXX XXX" /></div>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <FilePicker id="id-front" title="National ID · front" file={files.idFront} onChange={(file) => onFile('idFront', file)} />
        <FilePicker id="id-back" title="National ID · back" file={files.idBack} onChange={(file) => onFile('idBack', file)} />
        <FilePicker id="organizer-photo" title="Organizer photo" file={files.organizerPhoto} onChange={(file) => onFile('organizerPhoto', file)} />
      </div>
      {failure && <p role="alert" className="text-sm text-[#f0a89c]">{failure}</p>}
      <button type="submit" className="vt-btn vt-primary w-full sm:w-auto" disabled={busy}><UploadCloud className="w-4 h-4" />{busy ? 'Uploading and submitting…' : 'Submit for review'}</button>
      {email && <p className="text-[11px] text-[#7E9A88]">Application updates will be associated with {email}.</p>}
    </form></Form>
  </div>;
}

function FilePicker({ id, title, file, onChange }: { id: string; title: string; file?: File; onChange: (file?: File) => void }) {
  return <div><label htmlFor={id} className="vt-label">{title}</label><label htmlFor={id} className="flex min-h-[92px] cursor-pointer items-center gap-3 rounded-lg border border-dashed border-[#31523b] bg-[#111d17] px-3 py-3 hover:border-[#22C35D]/70 transition-colors">
    <span className="grid w-9 h-9 shrink-0 place-items-center rounded-md bg-[#1e3a24] text-[#22C35D]">{file ? <CheckCircle2 className="w-4 h-4" /> : <FileImage className="w-4 h-4" />}</span>
    <span className="min-w-0"><span className="block text-xs font-semibold truncate">{file ? file.name : 'Choose image'}</span><span className="block text-[10px] text-[#7E9A88] mt-1">JPG, PNG or WebP · up to 5 MB</span></span>
  </label><input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => onChange(event.currentTarget.files?.[0])} /></div>;
}
