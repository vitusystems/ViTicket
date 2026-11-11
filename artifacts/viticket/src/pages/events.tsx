import { useEffect, useMemo, useState } from 'react';
import { useSearch, useLocation } from 'wouter';
import { Search, X, CalendarSearch } from 'lucide-react';
import { useGetDiscovery, useListEvents, getListEventsQueryKey } from '@workspace/api-client-react';
import { EventCard, EventCardSkeleton } from '@/components/event-card';
import { EmptyState, ErrorState, PageHeader } from '@/components/layout';
import { usePageMeta } from '@/lib/viticket';
import { finitePoll } from '@/lib/viticket';

const DATES = [
  { v: 'any', label: 'Any date' },
  { v: 'week', label: 'Next 7 days' },
  { v: 'month', label: 'Next 30 days' },
  { v: 'weekend', label: 'Weekends' },
];

export default function Events() {
  usePageMeta('Browse events', 'Search concerts, theatre, nightlife and sport across Uganda.');
  const qs = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const [q, setQ] = useState(qs.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const category = qs.get('category') ?? '';
  const city = qs.get('city') ?? '';
  const [date, setDate] = useState('any');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(qs);
    if (v) n.set(k, v);
    else n.delete(k);
    const s = n.toString();
    navigate(`/events${s ? '?' + s : ''}`, { replace: true });
  };

  const params = useMemo(() => {
    const p: { search?: string; category?: string; city?: string } = {};
    if (debounced) p.search = debounced;
    if (category) p.category = category;
    if (city) p.city = city;
    return p;
  }, [debounced, category, city]);

  const discovery = useGetDiscovery();
  const events = useListEvents(params, { query: { queryKey: getListEventsQueryKey(params), refetchInterval: finitePoll(30000), placeholderData: (prev) => prev } });

  const filtered = useMemo(() => {
    const now = Date.now();
    return [...(events.data ?? [])]
      .filter((e) => {
        const t = new Date(e.startsAt).getTime();
        if (date === 'week') return t >= now && t <= now + 7 * 864e5;
        if (date === 'month') return t >= now && t <= now + 30 * 864e5;
        if (date === 'weekend') {
          const d = new Date(e.startsAt).getDay();
          return d === 0 || d === 5 || d === 6;
        }
        return true;
      })
      .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
  }, [events.data, date]);

  const anyFilter = !!(q || category || city || date !== 'any');

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="All events" title="What are you in the mood for?" />

      <div className="sticky top-16 z-30 -mx-4 px-4 md:mx-0 md:px-0 py-4 mt-6 bg-[#0B1410]/90 backdrop-blur-xl">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7E9A88]" />
          <input
            className="vt-input h-12 pl-11 pr-10 text-base"
            placeholder="Search artists, venues, nights..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            data-testid="input-search"
            type="search"
          />
          {q && (
            <button className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#7E9A88] hover:text-[#E7EFE9]" onClick={() => setQ('')} aria-label="Clear search" data-testid="button-clear-search"><X className="w-4 h-4" /></button>
          )}
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar">
          <button className="vt-chip" data-active={!category} onClick={() => setParam('category', '')} data-testid="chip-category-all">All</button>
          {(discovery.data?.categories ?? []).map((c) => (
            <button key={c} className="vt-chip" data-active={category === c} onClick={() => setParam('category', category === c ? '' : c)} data-testid={`chip-category-${c}`}>{c}</button>
          ))}
          <span className="w-px bg-[#1a2b21] mx-1 shrink-0" />
          {(discovery.data?.cities ?? []).map((c) => (
            <button key={c} className="vt-chip" data-active={city === c} onClick={() => setParam('city', city === c ? '' : c)} data-testid={`chip-city-${c}`}>{c}</button>
          ))}
          <span className="w-px bg-[#1a2b21] mx-1 shrink-0" />
          {DATES.map((d) => (
            <button key={d.v} className="vt-chip" data-active={date === d.v} onClick={() => setDate(d.v)} data-testid={`chip-date-${d.v}`}>{d.label}</button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between mt-2 mb-5 text-sm text-[#7E9A88]">
        <span data-testid="text-result-count">{events.isLoading ? 'Looking...' : `${filtered.length} ${filtered.length === 1 ? 'event' : 'events'}`}</span>
        {anyFilter && (
          <button className="text-[#22C35D] font-semibold hover:underline" onClick={() => { setQ(''); setDate('any'); navigate('/events', { replace: true }); }} data-testid="button-reset-filters">Reset filters</button>
        )}
      </div>

      {events.isError ? (
        <ErrorState onRetry={() => events.refetch()} />
      ) : events.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <EventCardSkeleton key={i} />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarSearch className="w-6 h-6" />}
          title="Nothing matches that night yet"
          body="Try a different city or date, or loosen the search. New events show up here as organisers list them."
          action={<button className="vt-btn vt-ghost" onClick={() => { setQ(''); setDate('any'); navigate('/events', { replace: true }); }}>Clear all filters</button>}
        />
      ) : (
        <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 transition-opacity ${events.isFetching ? 'opacity-70' : ''}`}>
          {filtered.map((e, i) => (
            <div key={e.id} className="vt-rise" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
              <EventCard event={e} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
