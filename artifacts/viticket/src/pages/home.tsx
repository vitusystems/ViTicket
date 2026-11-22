import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, ChevronLeft, ChevronRight, MapPin, Music, Drama, Moon, Trophy, Sparkles, Briefcase, Ticket, ScanLine } from 'lucide-react';
import { useGetDiscovery, useGetSiteContent, useListEvents } from '@workspace/api-client-react';
import { EventCard, EventCardSkeleton, EventImage, SaveButton } from '@/components/event-card';
import { ErrorState, Sk } from '@/components/layout';
import { eventDate, eventTime, ugx, usePageMeta } from '@/lib/viticket';
import { finitePoll } from '@/lib/viticket';

const CAT_ICON: Record<string, typeof Music> = {
  Music,
  'Arts & Theatre': Drama,
  Nightlife: Moon,
  Sports: Trophy,
  Experiences: Sparkles,
  Business: Briefcase,
};

export default function Home() {
  const siteContent = useGetSiteContent();
  const subtitle = siteContent.data?.subtitle === 'Discover live events, travel and tours across Uganda.'
    ? 'Discover live events and nights out across Uganda.'
    : siteContent.data?.subtitle;
  usePageMeta(siteContent.data?.title ?? 'Discover events across Uganda', subtitle ?? 'Find live events across Uganda with viticket.');
  const discovery = useGetDiscovery();
  const events = useListEvents(undefined, { query: { refetchInterval: finitePoll(30000), queryKey: ['/api/events'] } });

  const upcoming = useMemo(
    () => [...(events.data ?? [])].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)),
    [events.data],
  );
  const [heroIndex, setHeroIndex] = useState(0);
  const heroEvents = useMemo(() => {
    const available = upcoming.filter((event) =>
      event.visibility !== 'hidden' &&
      event.remaining > 0 &&
      Date.parse(event.startsAt) > Date.now(),
    );
    const featuredIds = new Set((discovery.data?.featured ?? []).map((event) => event.id));
    return [
      ...available.filter((event) => featuredIds.has(event.id)),
      ...available.filter((event) => !featuredIds.has(event.id)),
    ];
  }, [upcoming, discovery.data?.featured]);
  useEffect(() => {
    if (heroEvents.length < 2) return;
    const timer = window.setInterval(() => {
      setHeroIndex((index) => (index + 1) % heroEvents.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [heroEvents.length]);
  const hero = heroEvents.length ? heroEvents[heroIndex % heroEvents.length] : undefined;
  const moveHero = (direction: number) => {
    if (heroEvents.length < 2) return;
    setHeroIndex((index) => (index + direction + heroEvents.length) % heroEvents.length);
  };
  const thisWeekend = upcoming.slice(0, 8);
  const kampala = upcoming.filter((e) => e.city.toLowerCase() === 'kampala').slice(0, 4);

  return (
    <div>
      {/* HERO */}
      <section className="relative min-h-[50dvh] md:min-h-[86vh] flex items-end overflow-hidden">
        {events.isLoading && !hero ? (
          <div className="absolute inset-0 bg-[#0f1a14] vt-pulse" />
        ) : (
          <div key={hero?.id ?? 'empty-hero'} className="absolute inset-0">
            <EventImage src={hero?.image} alt={hero?.title ?? 'Live event'} className="vt-kenburns" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1410] via-[#0B1410]/55 to-[#0B1410]/20" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1410]/85 via-transparent to-transparent" />
        <div className="relative mx-auto max-w-7xl w-full px-4 md:px-8 pb-12 md:pb-20">
          <div className="vt-rise flex items-center gap-2.5 mb-5">
            <span className="status-dot" />
            <span className="vt-eyebrow">{events.data ? `${heroEvents.length} available event${heroEvents.length === 1 ? '' : 's'} across Uganda` : 'Discover events across Uganda'}</span>
          </div>
          <div key={hero?.id ?? 'empty-copy'} className="vt-rise">
            <h1 className="vt-h1 max-w-4xl" style={{ animationDelay: '80ms' }}>
              {hero ? hero.title : siteContent.data?.title ? siteContent.data.title : <>Somewhere out there,<br /><span className="text-[#22C35D]">your night</span> is waiting.</>}
            </h1>
            {subtitle && <p className="mt-5 max-w-2xl text-base md:text-lg text-[#d2dfd6] leading-relaxed" style={{ animationDelay: '130ms' }}>{subtitle}</p>}
          </div>
          {hero ? (
            <div className="mt-8 vt-rise flex flex-col gap-4" style={{ animationDelay: '180ms' }}>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <Link href={`/events/${hero.id}`} className="vt-btn vt-primary h-12 px-6" data-testid="button-hero-tickets">
                  Get tickets <ArrowRight className="w-4 h-4" />
                </Link>
                <div className="text-sm text-[#B9CCBF]">
                  <span className="font-semibold text-[#E7EFE9]">{eventDate(hero.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                  <span className="mx-2 text-[#5b7465]">/</span>
                  {hero.venue}, {hero.city}
                  <span className="mx-2 text-[#5b7465]">/</span>
                  from {ugx(hero.price)}
                </div>
              </div>
              {heroEvents.length > 1 && <div className="flex items-center gap-2" aria-label={`Event ${heroIndex % heroEvents.length + 1} of ${heroEvents.length}`}>
                <button type="button" onClick={() => moveHero(-1)} className="grid h-8 w-8 place-items-center rounded-md border border-white/20 bg-black/30 text-white" aria-label="Previous featured event" data-testid="button-hero-previous"><ChevronLeft className="h-4 w-4" /></button>
                {heroEvents.map((event, index) => <button key={event.id} type="button" onClick={() => setHeroIndex(index)} className={`h-2.5 rounded-sm transition-colors ${index === heroIndex % heroEvents.length ? 'w-6 bg-[#22C35D]' : 'w-2.5 bg-white/45 hover:bg-white/75'}`} aria-label={`Show ${event.title}`} aria-current={index === heroIndex % heroEvents.length ? 'true' : undefined} data-testid={`button-hero-event-${index}`} />)}
                <button type="button" onClick={() => moveHero(1)} className="grid h-8 w-8 place-items-center rounded-md border border-white/20 bg-black/30 text-white" aria-label="Next featured event" data-testid="button-hero-next"><ChevronRight className="h-4 w-4" /></button>
              </div>}
            </div>
          ) : (
            <div className="mt-8 flex gap-4">
              <Link href="/events" className="vt-btn vt-primary h-12 px-6" data-testid="button-hero-browse">Browse all events <ArrowRight className="w-4 h-4" /></Link>
            </div>
          )}
        </div>
      </section>

      {siteContent.data?.announcement && <div className="border-b border-[#31523b] bg-[#1a3020]">
        <div className="mx-auto max-w-7xl px-4 md:px-8 py-3 flex items-start gap-3 text-sm text-[#d4e3d8]" data-testid="text-home-announcement">
          <span className="mt-1.5 w-2 h-2 shrink-0 rounded-full bg-[#22C35D]" />
          <p>{siteContent.data.announcement}</p>
        </div>
      </div>}

      <div className="mx-auto max-w-7xl px-4 md:px-8">
        {/* CATEGORIES */}
        <section className="-mt-4 relative z-10">
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 md:mx-0 md:px-0">
            {discovery.isLoading
              ? Array.from({ length: 5 }).map((_, i) => <Sk key={i} className="h-12 w-36 shrink-0 rounded-full" />)
              : (discovery.data?.categories ?? []).filter((c) => !['Bus', 'Taxi', 'Tour'].includes(c)).map((c) => {
                  const Icon = CAT_ICON[c] ?? Sparkles;
                  return (
                    <Link key={c} href={`/events?category=${encodeURIComponent(c)}`} data-testid={`link-category-${c}`} className="group shrink-0 flex items-center gap-2.5 h-12 pl-2 pr-5 rounded-md bg-[#111D17] border border-[#1a2b21] hover:border-[#22C35D]/60 transition-all active:scale-95">
                      <span className="grid place-items-center w-8 h-8 rounded-full bg-[#1E3A24] text-[#22C35D] transition-colors"><Icon className="w-4 h-4" /></span>
                      <span className="text-sm font-semibold">{c}</span>
                    </Link>
                  );
                })}
          </div>
        </section>

        {/* TRAVEL */}
        <section className="mt-12 md:mt-16" data-testid="section-travel">
          <Link href="/travel" className="group relative block overflow-hidden rounded-2xl border border-[#1f3328] bg-[#0f1a14] hover:border-[#22C35D]/50 transition-colors" data-testid="link-home-travel">
            <div className="grid md:grid-cols-[1.1fr_1fr]">
              <div className="relative z-10 p-6 md:p-10 flex flex-col justify-center">
                <div className="vt-eyebrow mb-3 flex items-center gap-2"><span className="status-dot" />Coming soon</div>
                <h2 className="text-3xl md:text-[2.6rem] font-extrabold tracking-[-0.035em] leading-[1.02]">Travel and tours<br /><span className="text-[#7E9A88]">are coming soon.</span></h2>
                <p className="mt-3 text-sm text-[#B9CCBF] max-w-md">Bus, taxi and guided-tour bookings are being prepared. Ticket booking for events is available now.</p>
                <span className="mt-6 vt-chip self-start text-[#d7c57a] border-[#6b5b2f]">Travel bookings coming soon</span>
              </div>
              <div className="grid grid-cols-3 h-40 md:h-auto">
                {([['Bus', '/images/travel-bus.webp'], ['Taxi', '/images/travel-taxi.webp'], ['Tour', '/images/travel-tour.webp']] as const).map(([k, src], i) => (
                  <div key={k} className="relative overflow-hidden">
                    <img src={src} alt={`${k} travel`} loading="lazy" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" style={{ transitionDelay: `${i * 60}ms` }} />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B1410]/90 to-transparent" />
                    <span className="absolute bottom-3 left-3 text-xs font-bold uppercase tracking-[.14em]">{k}</span>
                  </div>
                ))}
              </div>
            </div>
          </Link>
        </section>

        {/* FEATURED STRIP */}
        <section className="mt-16 md:mt-24">
          <div className="flex items-end justify-between mb-6">
            <div>
              <div className="vt-eyebrow mb-2">Don't sleep on these</div>
              <h2 className="vt-h2">Coming up next</h2>
            </div>
            <Link href="/events" className="text-sm font-semibold text-[#22C35D] hover:underline underline-offset-4 flex items-center gap-1" data-testid="link-see-all">See all <ArrowRight className="w-4 h-4" /></Link>
          </div>
          {events.isError ? (
            <ErrorState onRetry={() => events.refetch()} />
          ) : (
            <div className="flex md:grid md:grid-cols-4 gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0">
              {events.isLoading
                ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="w-[78%] sm:w-[45%] md:w-auto shrink-0"><EventCardSkeleton /></div>)
                : thisWeekend.slice(0, 4).map((e, i) => (
                    <div key={e.id} className="w-[78%] sm:w-[45%] md:w-auto shrink-0 snap-start vt-rise" style={{ animationDelay: `${i * 70}ms` }}>
                      <EventCard event={e} />
                    </div>
                  ))}
            </div>
          )}
        </section>

        {/* SPOTLIGHT — editorial list */}
        {(discovery.data?.featured?.length ?? 0) > 1 && (
          <section className="mt-20 md:mt-28 grid md:grid-cols-[1fr_1.2fr] gap-10 items-start">
            <div className="md:sticky md:top-28">
              <div className="vt-eyebrow mb-3">Spotlight</div>
              <h2 className="text-4xl md:text-[3.5rem] font-extrabold tracking-[-0.035em] leading-[1]">The ones people will talk about on Monday.</h2>
              <p className="mt-5 text-[#7E9A88] max-w-md leading-relaxed">Browse music, theatre, sport and more from organizers around the country.</p>
            </div>
            <div className="flex flex-col divide-y divide-[#16241c] border-y border-[#16241c]">
              {discovery.data!.featured.map((e, i) => (
                <Link key={e.id} href={`/events/${e.id}`} className="group flex items-center gap-4 md:gap-6 py-5" data-testid={`link-spotlight-${e.id}`}>
                  <span className="font-mono text-xs text-[#5b7465] w-6">{String(i + 1).padStart(2, '0')}</span>
                  <div className="w-20 h-20 md:w-28 md:h-28 rounded-lg overflow-hidden shrink-0 border border-[#1a2b21]">
                    <EventImage src={e.image} alt={e.title} className="transition-transform duration-500 group-hover:scale-110" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#22C35D]">{eventDate(e.startsAt)} · {eventTime(e.startsAt)}</div>
                    <h3 className="mt-1 text-lg md:text-2xl font-bold tracking-tight group-hover:text-[#22C35D] transition-colors line-clamp-2">{e.title}</h3>
                    <div className="mt-1 text-sm text-[#7E9A88] flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{e.venue}, {e.city}</div>
                  </div>
                  <div className="hidden sm:flex flex-col items-end gap-2">
                    <SaveButton id={e.id} />
                    <span className="text-sm font-semibold">{ugx(e.price)}</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* CITIES */}
        <section className="mt-20 md:mt-28">
          <div className="vt-eyebrow mb-2">Where to</div>
          <h2 className="vt-h2 mb-6">Pick a city, any city</h2>
          <div className="flex flex-wrap gap-3">
            {discovery.isLoading
              ? Array.from({ length: 3 }).map((_, i) => <Sk key={i} className="h-24 w-48" />)
              : (discovery.data?.cities ?? []).map((c) => {
                  const n = (events.data ?? []).filter((e) => e.city === c).length;
                  return (
                    <Link key={c} href={`/events?city=${encodeURIComponent(c)}`} data-testid={`link-city-${c}`} className="group relative overflow-hidden min-w-[10rem] flex-1 sm:flex-none sm:w-56 h-24 rounded-xl border border-[#1a2b21] bg-[#111D17] p-4 flex flex-col justify-between hover:border-[#22C35D]/50 transition-colors">
                      <span className="text-2xl font-extrabold tracking-tight">{c}</span>
                      <span className="text-xs text-[#7E9A88]">{n} {n === 1 ? 'event' : 'events'} <ArrowRight className="inline w-3 h-3 ml-1 transition-transform group-hover:translate-x-1" /></span>
                    </Link>
                  );
                })}
          </div>
        </section>

        {/* KAMPALA */}
        {kampala.length > 0 && (
          <section className="mt-20 md:mt-28">
            <div className="flex items-end justify-between mb-6">
              <div>
                <div className="vt-eyebrow mb-2">After dark in the capital</div>
                <h2 className="vt-h2">Kampala, this season</h2>
              </div>
              <Link href="/events?city=Kampala" className="text-sm font-semibold text-[#22C35D] flex items-center gap-1">More <ArrowRight className="w-4 h-4" /></Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {kampala.map((e) => <EventCard key={e.id} event={e} variant="wide" />)}
            </div>
          </section>
        )}

        {/* HOW IT WORKS + ORGANIZER */}
        <section className="mt-20 md:mt-28 grid md:grid-cols-2 gap-4">
          <div className="vt-surface p-7 md:p-9">
            <Ticket className="w-6 h-6 text-[#22C35D]" />
            <h3 className="mt-5 text-2xl font-bold tracking-tight">Pick seats. Hold them. Breathe.</h3>
            <ol className="mt-5 space-y-3 text-sm text-[#B9CCBF]">
              <li className="flex gap-3"><span className="font-mono text-[#22C35D]">01</span>Choose an available ticket type and, for seated shows, your exact seats.</li>
              <li className="flex gap-3"><span className="font-mono text-[#22C35D]">02</span>We hold them for ten minutes while you fill in your details.</li>
              <li className="flex gap-3"><span className="font-mono text-[#22C35D]">03</span>Your ticket is issued after payment is verified.</li>
            </ol>
          </div>
          <div className="relative overflow-hidden rounded-lg border border-[#2a4d33] bg-[#1E3A24] p-7 md:p-9">
            <ScanLine className="relative w-6 h-6 text-[#22C35D]" />
            <h3 className="relative mt-5 text-2xl font-bold tracking-tight">Running the night instead?</h3>
            <p className="relative mt-3 text-sm text-[#cfe0d4] max-w-sm leading-relaxed">Create events, manage orders, export guest lists and assign your door team from one account.</p>
            <div className="relative mt-6 flex flex-wrap gap-2">
              <Link href="/organizer" className="vt-btn vt-primary" data-testid="link-organizer-cta">Open organizer</Link>
              <Link href="/check-in" className="vt-btn vt-ghost" data-testid="link-checkin-cta">Door check-in</Link>
            </div>
          </div>
        </section>

        {siteContent.data?.about && <section className="mt-14 md:mt-20 border-t border-[#1a2b21] pt-8 md:pt-10">
          <div className="grid md:grid-cols-[.7fr_1.3fr] gap-5 md:gap-12 items-start">
            <div><div className="vt-eyebrow mb-2">About Viticket</div><h2 className="text-2xl md:text-3xl font-bold tracking-tight">More of Uganda,<br />together.</h2></div>
            <p className="max-w-3xl text-sm md:text-base leading-7 text-[#a9bdb0]" data-testid="text-home-about">{siteContent.data.about}</p>
          </div>
        </section>}
      </div>
    </div>
  );
}
