import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Shield, Trash2, Users } from 'lucide-react';
import {
  getGetAccountQueryKey, getListEventTeamQueryKey, useAssignEventTeam,
  useListEvents, useListEventTeam, useRemoveEventTeam,
} from '@workspace/api-client-react';
import type { EventTeamMember, EventTeamRole } from '@workspace/api-client-react';
import { PageHeader, ErrorState } from '@/components/layout';
import { errMsg, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

const roles: { value: EventTeamRole; label: string; detail: string }[] = [
  { value: 'event_manager', label: 'Event manager', detail: 'Guest-list access for one event' },
  { value: 'box_office', label: 'Box office', detail: 'Offline-capable check-in at one gate' },
  { value: 'finance', label: 'Finance', detail: 'Reserved for future settlement access' },
];

export default function OrganizerTeam() {
  usePageMeta('Event team', 'Assign access to your event staff.');
  const qc = useQueryClient();
  const { toast } = useToast();
  const events = useListEvents();
  const team = useListEventTeam();
  const [eventId, setEventId] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<EventTeamRole>('event_manager');
  const [gate, setGate] = useState('Main gate');
  const members = team.data ?? [];

  const assign = useAssignEventTeam({ mutation: {
    onSuccess: async () => {
      setEmail('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListEventTeamQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetAccountQueryKey() }),
      ]);
      toast({ title: 'Team access updated' });
    },
    onError: e => toast({ title: 'Could not assign team member', description: errMsg(e), variant: 'destructive' }),
  } });
  const remove = useRemoveEventTeam({ mutation: {
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListEventTeamQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetAccountQueryKey() }),
      ]);
      toast({ title: 'Team access removed' });
    },
    onError: e => toast({ title: 'Could not remove access', description: errMsg(e), variant: 'destructive' }),
  } });

  const ownedEvents = useMemo(() => (events.data ?? []).filter(e => e.isOwned), [events.data]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId || !email.trim()) return;
    assign.mutate({ data: { eventId, email: email.trim(), role, ...(role === 'box_office' ? { gate: gate.trim() } : {}) } });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Organizer" title="Your event team" sub="Grant only the access each person needs. Staff must have an existing verified viticket account." />

      <form className="vt-surface p-5 md:p-6 mt-8 grid sm:grid-cols-2 gap-4" onSubmit={submit}>
        <label className="block sm:col-span-2"><span className="vt-label">Your event</span>
          <select className="vt-input w-full mt-1" required value={eventId} onChange={e => setEventId(e.target.value)} data-testid="select-team-event">
            <option value="">Choose an event</option>
            {ownedEvents.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        <label className="block"><span className="vt-label">Staff account email</span>
          <input className="vt-input w-full mt-1" required type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" data-testid="input-team-email" />
        </label>
        <label className="block"><span className="vt-label">Role</span>
          <select className="vt-input w-full mt-1" value={role} onChange={e => setRole(e.target.value as EventTeamRole)} data-testid="select-team-role">
            {roles.map(item => <option key={item.value} value={item.value}>{item.label} — {item.detail}</option>)}
          </select>
        </label>
        {role === 'box_office' && <label className="block sm:col-span-2"><span className="vt-label">Assigned gate</span>
          <input className="vt-input w-full mt-1" required maxLength={80} value={gate} onChange={e => setGate(e.target.value)} data-testid="input-team-gate" />
        </label>}
        <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
          <button className="vt-btn vt-primary" type="submit" disabled={assign.isPending || !ownedEvents.length} data-testid="button-team-assign">
            <Users className="w-4 h-4" />{assign.isPending ? 'Assigning…' : 'Assign access'}
          </button>
          {!ownedEvents.length && <span className="text-sm text-[#7E9A88]">Create an event before assigning staff.</span>}
        </div>
        {assign.isError && <p className="sm:col-span-2 text-sm text-[#f0857a]">{errMsg(assign.error)}</p>}
      </form>

      <section className="mt-10">
        <h2 className="vt-h2 mb-4">Assigned staff</h2>
        {team.isError ? <ErrorState onRetry={() => team.refetch()} /> : members.length === 0 ? (
          <div className="vt-surface p-7 text-center text-sm text-[#7E9A88]">No extra team assignments yet.</div>
        ) : (
          <div className="vt-surface divide-y divide-[#16241c]">
            {members.map((member: EventTeamMember) => (
              <div key={member.id} className="flex flex-wrap items-center gap-3 p-4" data-testid={`row-team-${member.id}`}>
                <Shield className="w-4 h-4 text-[#22C35D]" />
                <div className="flex-1 min-w-[180px]">
                  <div className="font-semibold text-sm">{member.email}</div>
                  <div className="text-xs text-[#7E9A88]">{member.eventTitle}{member.gate ? ` · ${member.gate}` : ''} · {roles.find(r => r.value === member.role)?.label}</div>
                </div>
                <button type="button" className="vt-btn vt-ghost h-9 px-3" aria-label="Remove team member" onClick={() => remove.mutate({ id: member.id })} disabled={remove.isPending} data-testid={`button-team-remove-${member.id}`}>
                  <Trash2 className="w-4 h-4" /><span className="hidden sm:inline">Remove</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
