import "./_group.css";
import {
  ArrowUpRight, Check, ChevronRight, Eye, FileCheck2, Globe2, LayoutDashboard,
  LockKeyhole, LogOut, Save, ShieldCheck, Star, Users, Wallet,
} from "lucide-react";

const stats = [
  { label: "Events", value: "12", caption: "8 published", icon: Globe2, color: "#22c35d" },
  { label: "Organizers", value: "7", caption: "2 to review", icon: Users, color: "#3bd6a2" },
  { label: "Paid tickets", value: "438", caption: "Verified purchases", icon: FileCheck2, color: "#23c0cf" },
  { label: "Ticket sales", value: "UGX 8.42M", caption: "UGX 505,200 system fees", icon: Wallet, color: "#dfbc49" },
];

const bars = [
  { label: "Paid tickets", value: 438, color: "#20c5c5" },
  { label: "Events", value: 12, color: "#2ac17b" },
  { label: "Organizers", value: 7, color: "#7d7df4" },
  { label: "To review", value: 2, color: "#e8b83c" },
];

function SidebarItem({ icon: Icon, label, active = false, badge }: { icon: typeof LayoutDashboard; label: string; active?: boolean; badge?: string }) {
  return (
    <div className={`flex h-10 items-center gap-3 rounded-md px-3 text-[13px] font-medium ${active ? "bg-[#123b25] text-[#43d976] shadow-[inset_0_0_0_1px_rgba(34,195,93,.12)]" : "text-[#91a398]"}`}>
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{label}</span>
      {badge && <span className="rounded-full bg-[#1e3527] px-2 py-0.5 text-[10px] text-[#bbd2c2]">{badge}</span>}
    </div>
  );
}

export function VituMoviesStyle() {
  return (
    <div className="min-h-screen bg-[#09130e] text-[#e7efe9] md:flex">
      <aside className="hidden min-h-screen w-[220px] shrink-0 flex-col border-r border-[#17251d] bg-[#101c15] md:flex">
        <div className="flex h-[62px] items-center gap-3 border-b border-[#17251d] px-5">
          <div className="grid h-7 w-7 place-items-center rounded-md bg-[#133c23] text-[#32db70]"><ShieldCheck className="h-4 w-4" /></div>
          <span className="text-sm font-extrabold tracking-tight text-[#43d976]">VITICKET ADMIN</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3 pt-4">
          <SidebarItem icon={LayoutDashboard} label="Dashboard" active />
          <SidebarItem icon={FileCheck2} label="Applications" badge="2" />
          <SidebarItem icon={Globe2} label="Events" />
          <SidebarItem icon={Wallet} label="Payments" />
          <SidebarItem icon={Users} label="Organizers" />
          <div className="px-3 pb-1 pt-5 text-[9px] font-bold uppercase tracking-[.17em] text-[#5d7567]">Site management</div>
          <SidebarItem icon={Save} label="Homepage CMS" />
          <SidebarItem icon={Eye} label="View site" />
        </nav>
        <div className="border-t border-[#17251d] p-3">
          <div className="flex h-10 items-center gap-3 rounded-md px-3 text-[12px] text-[#91a398]"><LockKeyhole className="h-4 w-4" />Lock dashboard</div>
          <div className="flex h-10 items-center gap-3 rounded-md px-3 text-[12px] text-[#91a398]"><LogOut className="h-4 w-4" />Sign out</div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="border-b border-[#17251d] bg-[#0b1710] px-4 py-3 md:hidden">
          <div className="font-bold text-[#43d976]">VITICKET ADMIN</div>
          <nav className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
            {["Dashboard", "Applications", "Events", "Payments", "Homepage"].map((label, i) => <span key={label} className={`whitespace-nowrap rounded-md px-3 py-2 text-[11px] ${i === 0 ? "bg-[#123b25] text-[#43d976]" : "text-[#91a398]"}`}>{label}</span>)}
          </nav>
        </div>

        <div className="mx-auto max-w-[1440px] p-4 md:p-7 lg:p-8">
          <header className="mb-7 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.19em] text-[#39cc6b]">Platform control</div>
              <h1 className="mt-1 text-[25px] font-extrabold tracking-[-.035em] md:text-[29px]">Dashboard overview</h1>
              <p className="mt-1 text-[13px] text-[#7e9787]">Good afternoon. Here is your marketplace at a glance.</p>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-[#789080]">
              <span className="mr-1 hidden items-center gap-1.5 sm:flex"><i className="h-1.5 w-1.5 rounded-full bg-[#36d777]" />Live overview</span>
              <button className="flex h-8 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-[#d9e5dc]"><Eye className="h-3.5 w-3.5" />View site<ArrowUpRight className="h-3 w-3" /></button>
              <button aria-label="Refresh dashboard" className="grid h-8 w-8 place-items-center rounded-md border border-[#24372b] text-[#a6b8ac]"><span className="text-sm">↻</span></button>
            </div>
          </header>

          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {stats.map(({ label, value, caption, icon: Icon, color }) => (
              <article key={label} className="flex min-h-[119px] flex-col justify-between rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[.11em] text-[#829889]"><span className="truncate">{label}</span><Icon className="h-4 w-4 shrink-0" style={{ color }} /></div>
                <div className="text-[23px] font-bold tracking-tight tabular-nums md:text-[25px]">{value}</div>
                <div className="truncate text-[10px] text-[#73897a]">{caption}</div>
              </article>
            ))}
          </section>

          <section className="mt-5 rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex items-center gap-2 text-[13px] font-bold"><LayoutDashboard className="h-4 w-4 text-[#39cc6b]" />Platform activity</div><p className="mt-0.5 text-[10px] text-[#73897a]">Current totals across your marketplace</p></div>
              <span className="rounded-md border border-[#24372b] bg-[#0d1711] px-2.5 py-1.5 text-[10px] text-[#92a697]">Live totals</span>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
              {bars.map((bar, i) => (
                <div key={bar.label}>
                  <div className="mb-2 flex items-center justify-between text-[10px]"><span className="text-[#849a8b]">{bar.label}</span><span className="font-mono text-[#d7e4db]">{bar.value}</span></div>
                  <div className="h-[6px] overflow-hidden rounded-full bg-[#09130e]"><div className="h-full rounded-full" style={{ width: `${[100, 48, 34, 21][i]}%`, background: bar.color, boxShadow: `0 0 10px ${bar.color}70` }} /></div>
                </div>
              ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[#1b2b21] pt-4 sm:grid-cols-4">
              {bars.map((item) => <div key={item.label} className="rounded-md bg-[#0b1710] px-3 py-2.5"><div className="text-[9px] text-[#779080]">{item.label}</div><div className="mt-1 text-lg font-bold" style={{ color: item.color }}>{item.value}</div></div>)}
            </div>
          </section>

          <section className="mt-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div><div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Trust & safety</div><h2 className="mt-1 text-[18px] font-bold">Organizer applications</h2></div>
              <button className="flex items-center gap-1 text-[10px] text-[#79d995]">Open review queue<ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
            <article className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><div className="flex items-center gap-2 text-[13px] font-bold">Kampala Live Experiences <span className="rounded-full border border-[#65552c] bg-[#292516] px-2 py-0.5 text-[9px] font-semibold text-[#e2ca67]">Needs review</span></div><p className="mt-1 text-[10px] text-[#7e9787]">2 active phone numbers · Fee paid · Submitted Nov 21</p></div>
                <button className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#20bd5b] px-3 text-[10px] font-bold text-[#04130a]"><Check className="h-3.5 w-3.5" />Review application</button>
              </div>
              <div className="mt-4 grid max-w-[510px] grid-cols-3 gap-2">
                {["ID front", "ID back", "Applicant photo"].map((label) => <div key={label} className="grid aspect-[4/3] place-items-center rounded-md border border-[#26392d] bg-[#0b1410] text-[9px] uppercase tracking-wider text-[#6e8878]">{label}</div>)}
              </div>
            </article>
          </section>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5">
              <div className="flex items-center justify-between"><div><div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Marketplace</div><h2 className="mt-1 text-[17px] font-bold">Public events</h2></div><Globe2 className="h-4 w-4 text-[#36c969]" /></div>
              <div className="mt-4 flex items-center justify-between border-t border-[#1b2b21] pt-3"><div><div className="text-[12px] font-semibold">Kampala Food & Music Fest</div><div className="mt-1 text-[10px] text-[#7e9787]">Kampala · Nov 29, 2026</div></div><div className="flex gap-1.5 text-[#819689]"><Star className="h-4 w-4" /><ShieldCheck className="h-4 w-4" /></div></div>
            </section>
            <section className="rounded-xl border border-[#1b2b21] bg-[#101c15] p-4 md:p-5">
              <div className="flex items-center justify-between"><div><div className="text-[9px] font-bold uppercase tracking-[.18em] text-[#36c969]">Site management</div><h2 className="mt-1 text-[17px] font-bold">Homepage content</h2></div><Save className="h-4 w-4 text-[#36c969]" /></div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1b2b21] pt-3"><p className="text-[11px] text-[#7e9787]">Manage titles, announcements and public site copy.</p><button className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#20bd5b] px-3 text-[10px] font-bold text-[#04130a]"><Save className="h-3.5 w-3.5" />Edit content</button></div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
