import { Link } from 'wouter';
import { ArrowRight, Bus, Compass, MapPinned } from 'lucide-react';
import { usePageMeta } from '@/lib/viticket';

export default function Travel() {
  usePageMeta('Travel coming soon', 'Bus, taxi and tour bookings are coming soon to Viticket.');

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 pt-8 md:pt-14">
      <section className="relative isolate min-h-[54dvh] overflow-hidden rounded-2xl border border-[#294332] bg-[#0f1a14]">
        <img
          src="/images/travel-bus.webp"
          alt=""
          className="absolute inset-0 -z-10 h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0B1410] via-[#0B1410]/90 to-[#0B1410]/45" />
        <div className="flex min-h-[54dvh] max-w-3xl flex-col justify-center p-6 md:p-12">
          <div className="vt-chip mb-5 w-fit border-[#6b5b2f] text-[#e3cf82]">
            <span className="status-dot" />
            Coming soon
          </div>
          <h1 className="vt-h1">Travel bookings are on the way.</h1>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-[#B9CCBF] md:text-base">
            We’re preparing bus, shared-taxi and guided-tour bookings for Viticket. Travel departures can’t be reserved yet.
          </p>
          <div className="mt-7 flex flex-wrap gap-2 text-xs text-[#9db4a4]">
            <span className="vt-chip"><Bus className="h-4 w-4 text-[#22C35D]" />Bus</span>
            <span className="vt-chip"><MapPinned className="h-4 w-4 text-[#22C35D]" />Shared taxi</span>
            <span className="vt-chip"><Compass className="h-4 w-4 text-[#22C35D]" />Guided tours</span>
          </div>
          <Link href="/events" className="vt-btn vt-primary mt-8 w-fit">
            Explore events <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
