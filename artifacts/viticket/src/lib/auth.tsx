import { Fragment, type ReactNode } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'wouter';
import { Lock, ShieldCheck, LogIn } from 'lucide-react';
import { useGetAccount, getGetAccountQueryKey } from '@workspace/api-client-react';
import type { Account } from '@workspace/api-client-react';
import { EmptyState, ErrorState, Sk } from '@/components/layout';

export type Need = 'signed-in' | 'organizer' | 'door' | 'guest-list' | 'finance';

/** Account state, only fetched once Clerk confirms a signed-in session. */
export function useAccountState() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const signedIn = !!(isLoaded && isSignedIn);
  const account = useGetAccount({ query: { enabled: signedIn, queryKey: [...getGetAccountQueryKey(), userId], staleTime: 15000, refetchInterval: 15000 } });
  return { authLoaded: isLoaded, signedIn, userId: userId ?? null, account };
}

export function allows(a: Account | undefined, need: Need) {
  if (!a) return false;
  if (need === 'signed-in') return true;
  if (need === 'organizer') return a.role === 'organizer';
  if (need === 'guest-list') return a.role === 'organizer' || a.teamAssignments.some(x => x.role === 'event_manager');
  if (need === 'finance') return a.role === 'organizer' || a.teamAssignments.some(x => x.role === 'finance');
  return a.role === 'organizer' || a.assignments.length > 0 || a.teamAssignments.some(x => x.role === 'box_office');
}

function GateSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-10 space-y-4" data-testid="state-auth-loading">
      <Sk className="h-5 w-32" /><Sk className="h-12 w-2/3" /><Sk className="h-48 w-full" />
    </div>
  );
}

/**
 * Keeps protected pages unmounted until auth and role are known.
 * Children are keyed by user id so any local state resets on account changes.
 */
export function Protected({ need, children }: { need: Need; children: ReactNode }) {
  const { authLoaded, signedIn, userId, account } = useAccountState();
  if (!authLoaded) return <GateSkeleton />;
  if (!signedIn) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-14">
        <EmptyState icon={<LogIn className="w-6 h-6" />} title="Sign in to continue" body="Bookings, tickets and organizer tools belong to an account. Signing in is free; this sandbox demo never charges anything."
          action={<div className="flex gap-2 justify-center"><Link href="/sign-in" className="vt-btn vt-primary" data-testid="link-gate-sign-in">Sign in</Link><Link href="/sign-up" className="vt-btn vt-ghost" data-testid="link-gate-sign-up">Create account</Link></div>} />
      </div>
    );
  }
  if (account.isLoading) return <GateSkeleton />;
  if (account.isError || !account.data) return <div className="mx-auto max-w-xl px-4 pt-14"><ErrorState message="We could not load your account." onRetry={() => account.refetch()} /></div>;
  if (!allows(account.data, need)) {
    const door = need === 'door';
    const assignedPage = need === 'guest-list' || need === 'finance';
    return (
      <div className="mx-auto max-w-xl px-4 pt-14">
        <EmptyState icon={door ? <Lock className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
          title={door ? 'No door assignment yet' : assignedPage ? 'No matching event role' : 'Organizer tools are off'}
          body={door ? 'Door check-in is for organizers and staff assigned to a gate. Ask the organizer to add your verified sign-in email.' : assignedPage ? 'Open the event role link from your account, or ask the organizer to assign you to this event.' : 'Switch on organizer tools from your account to create and manage your own events. It grants nothing beyond your own events.'}
          action={<Link href="/account" className="vt-btn vt-primary" data-testid="link-gate-account">Go to account</Link>} />
      </div>
    );
  }
  return <Fragment key={userId ?? 'anon'}>{children}</Fragment>;
}
