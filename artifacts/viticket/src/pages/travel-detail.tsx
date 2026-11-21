import { Link } from 'wouter';
import { ArrowLeft, Bus } from 'lucide-react';
import { usePageMeta } from '@/lib/viticket';

export default function TravelDetail() {
  usePageMeta('Travel bookings coming soon', 'Travel bookings are not open yet on Viticket.');

  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 pt-8 md:pt-14">
      <Link href="/travel" className="inline-flex items-center gap-2 text-sm text-[#9db4a4] hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Travel
      </Link>
      <section className="vt-surface mt-6 p-7 md:p-10">
        <span className="grid h-12 w-12 place-items-center rounded-xl border border-[#22C35D]/30 bg-[#1E3A24] text-[#22C35D]">
          <Bus className="h-6 w-6" />
        </span>
        <div className="vt-eyebrow mt-6 text-[#d7c57a]">Coming soon</div>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">Travel bookings aren’t open yet.</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#9db4a4]">
          Bus, shared-taxi and tour reservations are being prepared. No travel payment or seat booking is available at this time.
        </p>
        <Link href="/events" className="vt-btn vt-primary mt-7">Browse events</Link>
      </section>
    </div>
  );
}
