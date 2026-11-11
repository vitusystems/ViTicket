import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { useClerk, useUser } from '@clerk/react';
import { CalendarPlus, LogOut, ScanLine, ShieldCheck, Ticket } from 'lucide-react';
import { useBecomeOrganizer, getGetAccountQueryKey, getListEventsQueryKey } from '@workspace/api-client-react';
import { PageHeader } from '@/components/layout';
import { useAccountState } from '@/lib/auth';
import { errMsg, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';
import { PushSettings } from '@/components/push-settings';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

export default function AccountPage() {
  usePageMeta('Account', 'Your viticket account and roles.');
  const { account } = useAccountState();
  const { user } = useUser();
  const { signOut } = useClerk();
  const qc = useQueryClient();
  const { toast } = useToast();
  const become = useBecomeOrganizer({
    mutation: {
      onSuccess: (a) => {
        qc.setQueriesData({ queryKey: getGetAccountQueryKey() }, a);
        qc.invalidateQueries({ queryKey: getListEventsQueryKey() });
        toast({ title: 'Organizer tools on', description: 'You can now create and manage your own events.' });
      },
      onError: (e) => toast({ title: 'Could not switch on organizer tools', description: errMsg(e), variant: 'destructive' }),
    },
  });
  const a = account.data!;
  const email = user?.primaryEmailAddress?.emailAddress;

  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Account" title={user?.firstName ? `Hi, ${user.firstName}` : 'Your account'} sub={email ? `Signed in as ${email}.` : undefined}
        action={<button className="vt-btn vt-ghost" onClick={() => signOut({ redirectUrl: basePath || '/' })} data-testid="button-sign-out"><LogOut className="w-4 h-4" />Sign out</button>} />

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
              <p className="text-sm text-[#7E9A88] mt-3 leading-relaxed">Running a show? Switch on organizer tools to list events of your own. This only covers events you create. It gives no access to other organizers' events, guests or sales.</p>
              <button className="vt-btn vt-primary mt-5" disabled={become.isPending} onClick={() => become.mutate()} data-testid="button-become-organizer">
                <ShieldCheck className="w-4 h-4" />{become.isPending ? 'Switching on...' : 'Switch on organizer tools'}
              </button>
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
      <p className="text-xs text-[#7E9A88] mt-4">To try the full book-to-door demo on a seeded example event, switch on organizer tools. Its demo scanner accepts only tickets booked by your own account.</p>
      <p className="text-xs text-[#5b7465] mt-6">Sandbox demo: no payments are taken and demo tickets admit nobody to a real event.</p>
    </div>
  );
}
