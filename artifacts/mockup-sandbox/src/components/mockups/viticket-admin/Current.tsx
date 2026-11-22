import "./_group.css";
import { FileCheck2, Globe2, Save, ShieldCheck, Star, Users, Wallet } from "lucide-react";

const currentMetrics = [
  { label: "Events", value: "12", note: "8 published", icon: Globe2 },
  { label: "Organizers", value: "7", note: "2 applications to review", icon: Users },
  { label: "Paid tickets", value: "438", note: "", icon: FileCheck2 },
  { label: "Ticket sales (gross)", value: "UGX 8,420,000", note: "UGX 505,200 Viticket system fees", icon: Wallet },
];

function Metric({ label, value, note, icon: Icon }: (typeof currentMetrics)[number]) {
  return (
    <article className="min-h-[124px] rounded-xl border border-[#1a2b21] bg-[#111d17] p-5 flex flex-col justify-between">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[.12em] text-[#7e9a88]">
        {label}<Icon className="h-4 w-4 text-[#22c35d]" />
      </div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      {note && <div className="text-xs text-[#7e9a88]">{note}</div>}
    </article>
  );
}

export function Current() {
  return (
    <div className="min-h-screen bg-[#0b1410] p-6 md:p-11">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8">
          <div className="text-[10px] font-bold uppercase tracking-[.2em] text-[#22c35d]">ViTicket / Control room</div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Platform overview</h1>
          <p className="mt-2 text-sm text-[#7e9a88]">A clear view of the marketplace, organizers and public experience.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {currentMetrics.map((metric) => <Metric key={metric.label} {...metric} />)}
        </div>

        <section className="mt-9">
          <div className="mb-4">
            <div className="text-[10px] font-bold uppercase tracking-[.2em] text-[#22c35d]">Trust & safety</div>
            <h2 className="mt-1 text-xl font-bold">Organizer applications</h2>
          </div>
          <article className="rounded-xl border border-[#1a2b21] bg-[#111d17] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="font-bold">Kampala Live Experiences</h3><p className="mt-1 text-xs text-[#7e9a88]">2 active phone numbers · Submitted Nov 21</p></div>
              <span className="rounded-full border border-[#5b5130] bg-[#2a2718] px-2.5 py-1 text-[11px] font-semibold text-[#e4d58d]">Pending review</span>
            </div>
            <div className="mt-4 grid max-w-xl grid-cols-3 gap-2">
              {["ID front", "ID back", "Applicant photo"].map((label) => <div key={label} className="grid aspect-[4/3] place-items-center rounded-md border border-[#294332] bg-[#0b1410] text-[10px] uppercase tracking-wider text-[#7e9a88]">{label}</div>)}
            </div>
          </article>
        </section>

        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-[#1a2b21] bg-[#111d17] p-5">
            <div className="text-[10px] font-bold uppercase tracking-[.2em] text-[#22c35d]">Marketplace</div>
            <h2 className="mt-1 text-xl font-bold">Public events</h2>
            <div className="mt-4 flex items-center justify-between border-t border-[#1a2b21] py-4">
              <div><div className="font-semibold">Kampala Food & Music Fest</div><div className="mt-1 text-xs text-[#7e9a88]">Kampala · Nov 29, 2026</div></div>
              <div className="flex gap-2 text-[#7e9a88]"><Star className="h-4 w-4" /><ShieldCheck className="h-4 w-4" /></div>
            </div>
          </section>
          <section className="rounded-xl border border-[#1a2b21] bg-[#111d17] p-5">
            <div className="text-[10px] font-bold uppercase tracking-[.2em] text-[#22c35d]">Editorial</div>
            <h2 className="mt-1 text-xl font-bold">Homepage content</h2>
            <div className="mt-4 space-y-3">
              <div className="rounded-md border border-[#213528] bg-[#0b1410] px-3 py-2.5 text-sm">Homepage title</div>
              <div className="rounded-md border border-[#213528] bg-[#0b1410] px-3 py-2.5 text-sm text-[#7e9a88]">About ViTicket…</div>
              <button className="inline-flex h-9 items-center gap-2 rounded-md bg-[#22c35d] px-3 text-xs font-bold text-[#06110a]"><Save className="h-4 w-4" />Save homepage</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
