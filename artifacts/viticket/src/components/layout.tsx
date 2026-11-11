import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { Compass, Heart, Ticket, LayoutDashboard, ScanLine, Search, HelpCircle, Bus, UserRound } from 'lucide-react';
import { useAccountState, allows } from '@/lib/auth';

const NAV = [
  { href: '/', label: 'Discover', icon: Compass },
  { href: '/events', label: 'Events', icon: Search },
  { href: '/travel', label: 'Travel', icon: Bus },
  { href: '/saved', label: 'Saved', icon: Heart },
  { href: '/tickets', label: 'Tickets', icon: Ticket },
  { href: '/organizer', label: 'Organize', icon: LayoutDashboard },
];

function useNav() {
  const { signedIn, account } = useAccountState();
  const a = account.data;
  const nav = NAV.filter((n) => (n.href === '/tickets' ? signedIn : n.href === '/organizer' ? allows(a, 'organizer') : true));
  if (signedIn && a && !allows(a, 'organizer')) nav.push({ href: '/account', label: 'Organize', icon: LayoutDashboard });
  return { nav, signedIn, door: allows(a, 'door'), org: allows(a, 'organizer') };
}

function active(loc: string, href: string) {
  return href === '/' ? loc === '/' : loc === href || loc.startsWith(href + '/');
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 group" data-testid="link-home">
      <span className="relative grid place-items-center w-8 h-8 rounded-[7px] bg-[#1E3A24] border border-[#22C35D]/40 shadow-[0_0_18px_-4px_rgba(34,195,93,.7)] transition-transform group-hover:-rotate-6">
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="#22C35D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6l8 13 8-13" />
        </svg>
      </span>
      <span className="font-extrabold text-[1.15rem] tracking-[-0.04em]">viticket</span>
    </Link>
  );
}

export function DemoBadge() {
  return (
    <Link
      href="/help"
      className="inline-flex items-center gap-1.5 rounded-full border border-[#2a4d33] bg-[#0f1a14] px-2.5 py-1 text-[11px] font-medium text-[#9bb7a5] hover:text-[#E7EFE9] transition-colors"
      data-testid="badge-demo"
      title="Sandbox demo. No money is charged and tickets are not valid for entry."
    >
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400/90" />
      Sandbox demo
    </Link>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const { nav, signedIn, door, org } = useNav();
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="sticky top-0 z-40 border-b border-[#16241c] bg-[#0B1410]/80 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 md:px-8 h-16 flex items-center gap-6">
          <Logo />
          <nav className="hidden md:flex items-center gap-1 ml-4">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                data-testid={`nav-${n.label.toLowerCase()}`}
                className={`relative px-3 py-2 text-sm font-medium rounded-md transition-colors ${active(loc, n.href) ? 'text-[#E7EFE9]' : 'text-[#7E9A88] hover:text-[#E7EFE9]'}`}
              >
                {n.label}
                {active(loc, n.href) && <span className="absolute left-3 right-3 -bottom-[13px] h-[2px] rounded-full bg-[#22C35D] shadow-[0_0_10px_#22C35D]" />}
              </Link>
            ))}
            {door && <Link href="/check-in" data-testid="nav-check-in" className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${active(loc, '/check-in') ? 'text-[#E7EFE9]' : 'text-[#7E9A88] hover:text-[#E7EFE9]'}`}>
              Door
            </Link>}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <DemoBadge />
            <Link href="/help" className="hidden md:grid place-items-center w-9 h-9 rounded-md text-[#7E9A88] hover:text-[#E7EFE9] hover:bg-[#111D17]" data-testid="link-help" aria-label="Help">
              <HelpCircle className="w-[18px] h-[18px]" />
            </Link>
            {signedIn ? (
              <Link href="/account" className={`grid place-items-center w-9 h-9 rounded-md border border-[#1a2b21] ${active(loc, '/account') ? 'text-[#22C35D] bg-[#1E3A24]' : 'text-[#7E9A88] hover:text-[#E7EFE9] bg-[#111D17]'}`} data-testid="link-account" aria-label="Account">
                <UserRound className="w-[18px] h-[18px]" />
              </Link>
            ) : (
              <Link href="/sign-in" className="vt-btn vt-primary h-9 px-3 text-sm" data-testid="link-sign-in">Sign in</Link>
            )}
            {door && <Link href="/check-in" className="md:hidden grid place-items-center w-9 h-9 rounded-md text-[#7E9A88] hover:text-[#E7EFE9] bg-[#111D17] border border-[#1a2b21]" data-testid="link-checkin-mobile" aria-label="Door check-in">
              <ScanLine className="w-[18px] h-[18px]" />
            </Link>}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-24 md:pb-0">{children}</main>

      <footer className="hidden md:block border-t border-[#16241c] mt-20">
        <div className="mx-auto max-w-7xl px-8 py-10 flex items-start justify-between gap-8 text-sm text-[#7E9A88]">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-3 leading-relaxed">A demo of event and travel ticketing for Uganda. No money is charged and no ticket here admits anyone anywhere.</p>
          </div>
          <div className="flex gap-12">
            <div className="flex flex-col gap-2">
              <span className="vt-label">Fans</span>
              <Link href="/events" className="hover:text-[#E7EFE9]">Browse events</Link>
              {signedIn && <Link href="/tickets" className="hover:text-[#E7EFE9]">My tickets</Link>}
              <Link href="/saved" className="hover:text-[#E7EFE9]">Saved</Link>
              <Link href="/travel" className="hover:text-[#E7EFE9]">Travel and tours</Link>
            </div>
            <div className="flex flex-col gap-2">
              <span className="vt-label">Organizers</span>
              {org ? <>
                <Link href="/organizer" className="hover:text-[#E7EFE9]">Dashboard</Link>
                <Link href="/organizer/attendees" className="hover:text-[#E7EFE9]">Guest list</Link>
                <Link href="/organizer/gates" className="hover:text-[#E7EFE9]">Door team</Link>
              </> : signedIn ? <Link href="/account" className="hover:text-[#E7EFE9]">Start organizing</Link> : <Link href="/sign-up" className="hover:text-[#E7EFE9]">Create an account</Link>}
              {door && <Link href="/check-in" className="hover:text-[#E7EFE9]">Door check-in</Link>}
              <Link href="/help" className="hover:text-[#E7EFE9]">Help</Link>
            </div>
          </div>
        </div>
      </footer>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-[#1a2b21] bg-[#0B1410]/92 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map((n) => {
            const on = active(loc, n.href);
            const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} data-testid={`tab-${n.label.toLowerCase()}`} className="relative flex flex-col items-center justify-center gap-1 h-16 active:scale-95 transition-transform">
                {on && <span className="absolute top-0 w-8 h-[2px] rounded-full bg-[#22C35D] shadow-[0_0_10px_#22C35D]" />}
                <Icon className={`w-5 h-5 transition-colors ${on ? 'text-[#22C35D]' : 'text-[#7E9A88]'}`} strokeWidth={on ? 2.4 : 2} />
                <span className={`text-[10px] font-medium ${on ? 'text-[#E7EFE9]' : 'text-[#7E9A88]'}`}>{n.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function PageHeader({ eyebrow, title, sub, action }: { eyebrow?: string; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 vt-rise">
      <div>
        {eyebrow && <div className="vt-eyebrow mb-3">{eyebrow}</div>}
        <h1 className="text-[2.25rem] md:text-[3.25rem] font-extrabold tracking-[-0.035em] leading-[1.02]">{title}</h1>
        {sub && <p className="mt-3 text-[#7E9A88] max-w-xl leading-relaxed">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="vt-surface relative overflow-hidden px-6 py-14 text-center flex flex-col items-center" data-testid="state-empty">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,195,93,.10),transparent_60%)] pointer-events-none" />
      <div className="relative w-14 h-14 rounded-2xl grid place-items-center bg-[#1E3A24] border border-[#22C35D]/30 text-[#22C35D] mb-5">{icon}</div>
      <h3 className="relative text-xl font-bold tracking-tight">{title}</h3>
      <p className="relative mt-2 text-[#7E9A88] max-w-sm text-sm leading-relaxed">{body}</p>
      {action && <div className="relative mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div className="vt-surface px-6 py-12 text-center flex flex-col items-center border-[#4a2420]" data-testid="state-error">
      <h3 className="text-lg font-bold">That didn't load</h3>
      <p className="mt-2 text-sm text-[#7E9A88] max-w-sm">{message || 'The demo server did not answer. Check your connection and try again.'}</p>
      <button className="vt-btn vt-ghost mt-5" onClick={onRetry} data-testid="button-retry">Try again</button>
    </div>
  );
}

export function Sk({ className = '' }: { className?: string }) {
  return <div className={`rounded-md bg-[#132219] vt-pulse ${className}`} />;
}
