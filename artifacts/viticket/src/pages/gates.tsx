import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ArrowLeft, DoorOpen, Trash2, UserPlus } from 'lucide-react';
import { useListGateAssignments, getListGateAssignmentsQueryKey, useAssignGate, useRevokeGate, useListEvents, getGetAccountQueryKey } from '@workspace/api-client-react';
import { EmptyState, ErrorState, PageHeader, Sk } from '@/components/layout';
import { errMsg, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

export default function Gates() {
  usePageMeta('Door team', 'Assign door staff to gates for your events.');
  const qc = useQueryClient();
  const { toast } = useToast();
  const list = useListGateAssignments();
  const events = useListEvents();
  const mine = (events.data ?? []).filter((e) => e.isOwned);
  const [eventId, setEventId] = useState('');
  const [email, setEmail] = useState('');
  const [gate, setGate] = useState('Main gate');
  const [err, setErr] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: getListGateAssignmentsQueryKey() }); qc.invalidateQueries({ queryKey: getGetAccountQueryKey() }); };
  const assign = useAssignGate({
    mutation: {
      onSuccess: (g) => { setErr(''); setEmail(''); refresh(); toast({ title: 'Assigned', description: `${g.email} can scan at ${g.gate}.` }); },
      onError: (e) => setErr(errMsg(e, 'Assignment refused. The email must belong to an existing account with a verified address.')),
    },
  });
  const revoke = useRevokeGate({
    mutation: {
      onSuccess: () => { refresh(); toast({ title: 'Access removed' }); },
      onError: (e) => toast({ title: 'Could not remove', description: errMsg(e), variant: 'destructive' }),
    },
  });

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const ev_ = eventId || mine[0]?.id;
    if (!ev_) return setErr('Create an event first.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Enter a valid email address.');
    if (!gate.trim()) return setErr('Name the gate.');
    assign.mutate({ data: { eventId: ev_, email: email.trim().toLowerCase(), gate: gate.trim().slice(0, 80) } });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <Link href="/organizer" className="inline-flex items-center gap-1.5 text-sm text-[#7E9A88] hover:text-[#E7EFE9] mb-4" data-testid="link-back"><ArrowLeft className="w-4 h-4" />Dashboard</Link>
      <PageHeader eyebrow="Organizer" title="Door team" sub="Give a person scan access to one gate of one of your events. They must already have a viticket account with a verified email." />

      <div className="grid lg:grid-cols-[1fr_1.3fr] gap-6 mt-10">
        <form onSubmit={submit} className="vt-surface p-6 space-y-4 h-fit" data-testid="form-assign">
          <h2 className="vt-h2">Add someone</h2>
          {events.isLoading ? <Sk className="h-10" /> : mine.length === 0 ? (
            <p className="text-sm text-[#7E9A88]">You have no events yet. <Link href="/organizer" className="text-[#22C35D]">Create one</Link> first.</p>
          ) : (
            <label className="block"><span className="vt-label">Event</span>
              <select className="vt-input w-full mt-1" value={eventId || mine[0].id} onChange={(e) => setEventId(e.target.value)} data-testid="select-event">
                {mine.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
              </select>
            </label>
          )}
          <label className="block"><span className="vt-label">Their sign-in email</span>
            <input className="vt-input w-full mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nakato@example.ug" data-testid="input-email" />
          </label>
          <label className="block"><span className="vt-label">Gate</span>
            <input className="vt-input w-full mt-1" maxLength={80} value={gate} onChange={(e) => setGate(e.target.value)} data-testid="input-gate" />
          </label>
          {err && <p className="text-sm text-[#f0857a]" role="alert" data-testid="text-assign-error">{err}</p>}
          <button className="vt-btn vt-primary w-full" disabled={assign.isPending || mine.length === 0} data-testid="button-assign"><UserPlus className="w-4 h-4" />{assign.isPending ? 'Assigning...' : 'Assign to gate'}</button>
        </form>

        <section>
          <h2 className="vt-h2 mb-4">Current assignments</h2>
          {list.isLoading ? <div className="space-y-2"><Sk className="h-16" /><Sk className="h-16" /></div> : list.isError ? <ErrorState onRetry={() => list.refetch()} /> : (list.data ?? []).length === 0 ? (
            <EmptyState icon={<DoorOpen className="w-6 h-6" />} title="Nobody on the door yet" body="You can always scan your own events. Add helpers here when the queue gets long." />
          ) : (
            <div className="vt-surface divide-y divide-[#1a2b21]">
              {list.data!.map((g) => (
                <div key={g.id} className="p-4 flex items-center gap-3" data-testid={`row-gate-${g.id}`}>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{g.email}</div>
                    <div className="text-xs text-[#7E9A88] truncate">{g.gate} · {g.eventTitle}</div>
                  </div>
                  <button className="vt-btn vt-ghost h-9 px-3" disabled={revoke.isPending} onClick={() => { if (confirm(`Remove ${g.email} from ${g.gate}?`)) revoke.mutate({ id: g.id }); }} data-testid={`button-revoke-${g.id}`} aria-label="Remove"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
