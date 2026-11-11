import { useMemo, useState } from 'react';
import { ArrowLeftRight, CalendarDays, MapPinned, SearchX, X } from 'lucide-react';
import { useListTravel, getListTravelQueryKey } from '@workspace/api-client-react';
import type { ListTravelParams } from '@workspace/api-client-react';
import { EmptyState, ErrorState, Sk } from '@/components/layout';
import { KindIcon, TripCard } from '@/components/travel-bits';
import { errMsg, usePageMeta } from '@/lib/viticket';
import { KINDS, KIND_META, isTravel, ugDate, ugDateKey, type Kind } from '@/lib/travel';

export default function Travel() {
  usePageMeta('Travel and tours', 'Book demo seats on scheduled buses, shared taxis and guided tours across Uganda.', '/images/travel-bus.webp');
  const [kind, setKind] = useState<Kind | ''>('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState('');

  const all = useListTravel(undefined, { query: { queryKey: getListTravelQueryKey(), refetchInterval: 60000 } });
  const params: ListTravelParams = {
    ...(kind ? { kind } : {}),
    ...(origin ? { origin } : {}),
    ...(destination ? { destination } : {}),
    ...(date ? { date } : {}),
  };
  const hasFilter = Object.keys(params).length > 0;
  const filtered = useListTravel(params, { query: { queryKey: getListTravelQueryKey(params), refetchInterval: 30000, enabled: hasFilter } });
  const q = hasFilter ? filtered : all;

  const options = useMemo(() => {
    const trips = (all.data ?? []).filter(isTravel);
    const origins = [...new Set(trips.map((t) => t.travel.origin))].sort();
    const dests = [...new Set(trips.map((t) => t.travel.destination))].sort();
    const dates = [...new Set(trips.map((t) => ugDateKey(t.startsAt)))].filter(Boolean).sort().slice(0, 14);
    const counts = Object.fromEntries(KINDS.map((k) => [k, trips.filter((t) => t.travel.kind === k).length]));
    return { origins, dests, dates, counts };
  }, [all.data]);

  const trips = useMemo(() => [...(q.data ?? [])].filter(isTravel).sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)), [q.data]);
  const clear = () => { setKind(''); setOrigin(''); setDestination(''); setDate(''); };
  const swap = () => { setOrigin(destination); setDestination(origin); };
  const today = ugDateKey(Date.now());

  return (
    <div>
      <section className="relative overflow-hidden border-b border-[#16241c]">
        <div className="absolute inset-0">
          <img src={kind ? KIND_META[kind].image : '/images/travel-bus.webp'} alt="" className="w-full h-full object-cover opacity-40 vt-kenburns" key={kind || 'all'} />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B1410]/40 via-[#0B1410]/80 to-[#0B1410]" />
        </div>
        <div className="relative mx-auto max-w-6xl px-4 md:px-8 pt-12 md:pt-20 pb-8">
          <div className="vt-eyebrow mb-3 vt-rise">Going places</div>
          <h1 className="vt-h1 max-w-3xl vt-rise" style={{ animationDelay: '60ms' }}>The road out of town, in the same wallet.</h1>
          <p className="mt-4 text-[#B9CCBF] max-w-xl vt-rise" style={{ animationDelay: '120ms' }}>Scheduled coaches, per-seat shared taxis and guided day tours. Times shown in Uganda time (EAT). All operators here are fictional demo examples.</p>

          <div className="mt-8 vt-surface p-3 md:p-4 vt-rise bg-[#111D17]/90 backdrop-blur" style={{ animationDelay: '180ms' }}>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3 border-b border-[#1a2b21]">
              <button className="vt-chip" data-active={kind === ''} onClick={() => setKind('')} data-testid="filter-kind-all">All trips</button>
              {KINDS.map((k) => (
                <button key={k} className="vt-chip" data-active={kind === k} onClick={() => setKind(k)} data-testid={`filter-kind-${k.toLowerCase()}`}>
                  <KindIcon kind={k} className="w-4 h-4" />{KIND_META[k].label}
                  <span className="font-mono text-[11px] text-[#7E9A88]">{options.counts[k] ?? 0}</span>
                </button>
              ))}
            </div>
            <div className="grid md:grid-cols-[1fr_auto_1fr_1fr] gap-3 items-end pt-3">
              <div>
                <label className="vt-label" htmlFor="origin">From</label>
                <select id="origin" className="vt-input" value={origin} onChange={(e) => setOrigin(e.target.value)} data-testid="select-origin">
                  <option value="">Anywhere</option>
                  {options.origins.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <button type="button" onClick={swap} aria-label="Swap origin and destination" className="hidden md:grid place-items-center w-11 h-11 rounded-full border border-[#213528] text-[#7E9A88] hover:text-[#22C35D] hover:border-[#22C35D]/60 transition-all active:rotate-180 duration-300" data-testid="button-swap">
                <ArrowLeftRight className="w-4 h-4" />
              </button>
              <div>
                <label className="vt-label" htmlFor="destination">To</label>
                <select id="destination" className="vt-input" value={destination} onChange={(e) => setDestination(e.target.value)} data-testid="select-destination">
                  <option value="">Anywhere</option>
                  {options.dests.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="vt-label" htmlFor="date">Date (EAT)</label>
                <input id="date" type="date" className="vt-input [color-scheme:dark]" value={date} min={options.dates[0] ?? today} max={options.dates[options.dates.length - 1]} onChange={(e) => setDate(e.target.value)} data-testid="input-date" />
              </div>
            </div>
          </div>

          {options.dates.length > 0 && (
            <div className="mt-4 flex gap-2 overflow-x-auto no-scrollbar">
              {options.dates.map((d) => (
                <button key={d} onClick={() => setDate(date === d ? '' : d)} data-testid={`chip-date-${d}`} className={`shrink-0 rounded-lg border px-3 py-2 text-left transition-all active:scale-95 ${date === d ? 'border-[#22C35D] bg-[#1E3A24]' : 'border-[#1a2b21] bg-[#0f1a14]/80 hover:border-[#2f5a3a]'}`}>
                  <div className="text-[10px] uppercase tracking-[.14em] text-[#7E9A88]">{d === today ? 'Today' : ugDate(d + 'T12:00:00+03:00', { weekday: 'short' })}</div>
                  <div className="text-sm font-bold">{ugDate(d + 'T12:00:00+03:00', { day: 'numeric', month: 'short' })}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 md:px-8 pt-8">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-sm text-[#7E9A88]" data-testid="text-trip-count">
            {q.isLoading ? 'Looking for departures...' : `${trips.length} departure${trips.length === 1 ? '' : 's'}`}
            {date && <span className="inline-flex items-center gap-1 ml-2 text-[#B9CCBF]"><CalendarDays className="w-3.5 h-3.5" />{ugDate(date + 'T12:00:00+03:00', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
          </h2>
          {hasFilter && <button onClick={clear} className="text-sm font-semibold text-[#22C35D] flex items-center gap-1 hover:underline" data-testid="button-clear-filters"><X className="w-4 h-4" />Clear</button>}
        </div>

        {q.isLoading ? (
          <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Sk key={i} className="h-36 w-full rounded-xl" />)}</div>
        ) : q.isError ? (
          <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} />
        ) : trips.length === 0 ? (
          hasFilter ? (
            <EmptyState icon={<SearchX className="w-6 h-6" />} title="No departures match" body="Try another date or widen the route. Only the scheduled departures in this demo timetable are available." action={<button className="vt-btn vt-primary" onClick={clear} data-testid="button-empty-clear">Show all departures</button>} />
          ) : (
            <EmptyState icon={<MapPinned className="w-6 h-6" />} title="No trips scheduled yet" body="The demo timetable is empty right now. Check back shortly." />
          )
        ) : (
          <div className="space-y-3">{trips.map((t, i) => <TripCard key={t.id} trip={t} index={i} />)}</div>
        )}
      </section>
    </div>
  );
}
