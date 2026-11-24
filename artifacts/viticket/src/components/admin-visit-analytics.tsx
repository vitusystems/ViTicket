import { useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipProps,
} from 'recharts';
import { RefreshCw, Smartphone, TrendingUp, Users, Globe2 } from 'lucide-react';
import { getGetAdminVisitsQueryKey, useGetAdminVisits } from '@workspace/api-client-react';
import type { SiteVisitRoute } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';

const number = new Intl.NumberFormat('en-UG');
const GRID = 'rgba(255,255,255,0.08)';
const TICK = '#829889';
const ROUTE_LABELS: Record<SiteVisitRoute, string> = {
  home: 'Home',
  events: 'Events',
  event_detail: 'Event details',
  travel: 'Travel',
  travel_detail: 'Travel details',
  help: 'Help',
  documentation: 'Documentation',
  sign_in: 'Sign in',
  sign_up: 'Sign up',
  discover: 'Discover',
  saved: 'Saved events',
  tickets: 'Tickets',
  account: 'Account',
  checkout: 'Checkout',
  ticket_detail: 'Ticket details',
};

function dayLabel(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('en-UG', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

function VisitsTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-[#294332] bg-[#0b1410] px-3 py-2 text-xs text-[#e7efe9]">
      {label && <div className="mb-1 font-semibold text-[#b9ccbf]">{label}</div>}
      {payload.map((entry, index) => (
        <div key={`${entry.name ?? 'value'}-${index}`} className="flex items-center gap-2">
          {entry.color && <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: entry.color }} />}
          <span>{entry.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums">{typeof entry.value === 'number' ? number.format(entry.value) : entry.value}</span>
        </div>
      ))}
    </div>
  );
}

function VisitMetric({ label, value, icon: Icon, color }: { label: string; value: number; icon: typeof Globe2; color: string }) {
  return (
    <article className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4" data-testid={`metric-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[.1em] text-[#829889]">
        <span>{label}</span><Icon className="h-4 w-4 shrink-0" style={{ color }} />
      </div>
      <div className="mt-3 text-[22px] font-bold tabular-nums">{number.format(value)}</div>
    </article>
  );
}

export function AdminVisitAnalytics() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const params = { days };
  const visits = useGetAdminVisits(params, {
    query: {
      enabled: true,
      queryKey: getGetAdminVisitsQueryKey(params),
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
    },
  });

  if (visits.isError) return <ErrorState message="Site and app visit data could not be loaded." onRetry={() => void visits.refetch()} />;
  if (visits.isLoading || !visits.data) {
    return <div className="grid gap-4" aria-label="Loading visit analytics"><Sk className="h-24 rounded-lg" /><Sk className="h-[320px] rounded-lg" /></div>;
  }

  const data = visits.data;
  const daily = data.daily.map((item) => ({ ...item, label: dayLabel(item.date) }));
  const topRoutes = [...data.topRoutes].reverse().map((item) => ({
    ...item,
    label: `${item.channel === 'web' ? 'Site' : 'App'} · ${ROUTE_LABELS[item.route]}`,
  }));
  const hasVisits = data.summary.totalVisits > 0;

  return (
    <div className="space-y-4" data-testid="panel-admin-site-visits">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#829889]">Page and screen visits · last {days} days · East Africa time</p>
          <p className="mt-1 text-[10px] text-[#6f8576]">Unique counts are per browser or app install; the same person can count once in each channel.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="group" aria-label="Visit analytics date range">
            {([7, 30, 90] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDays(range)}
                aria-pressed={days === range}
                className={`h-8 rounded-md border px-2.5 text-xs ${days === range ? 'border-[#386447] bg-[#173322] text-[#dce8df]' : 'border-[#24372b] text-[#829889] hover:text-[#e7efe9]'}`}
                data-testid={`button-visit-range-${range}`}
              >{range}d</button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void visits.refetch()}
            disabled={visits.isFetching}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-xs text-[#a6b8ac] hover:text-[#e7efe9] disabled:opacity-50"
            data-testid="button-refresh-admin-visits"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${visits.isFetching ? 'animate-spin' : ''}`} />Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <VisitMetric label="Website visits" value={data.summary.webVisits} icon={Globe2} color="#43c08c" />
        <VisitMetric label="App visits" value={data.summary.mobileVisits} icon={Smartphone} color="#61A9BD" />
        <VisitMetric label="Unique website visitors" value={data.summary.webUniqueVisitors} icon={Users} color="#89a9ff" />
        <VisitMetric label="Unique app visitors" value={data.summary.mobileUniqueVisitors} icon={Users} color="#d2aa56" />
      </div>

      {!hasVisits ? (
        <div className="rounded-lg border border-[#1b2b21] bg-[#101c15] px-5 py-10 text-center text-sm text-[#829889]" data-testid="state-empty-admin-visits">
          Site and app visits will appear here as people browse ViTicket.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <article className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5 xl:col-span-2" data-testid="chart-admin-visit-trend">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><TrendingUp className="h-4 w-4 text-[#61A9BD]" />Website and app visits over time</div>
            <ResponsiveContainer width="100%" height={280} debounce={0}>
              <LineChart data={daily} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: TICK }} stroke={TICK} interval={Math.max(0, Math.floor(daily.length / 7) - 1)} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: TICK }} stroke={TICK} />
                <Tooltip content={<VisitsTooltip />} isAnimationActive={false} cursor={{ stroke: TICK, strokeDasharray: '3 3' }} />
                <Line type="linear" dataKey="webVisits" name="Website" stroke="#43c08c" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                <Line type="linear" dataKey="mobileVisits" name="Mobile app" stroke="#61A9BD" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </article>

          <article className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5 xl:col-span-2" data-testid="chart-admin-top-visit-routes">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><TrendingUp className="h-4 w-4 text-[#43c08c]" />Most visited pages and screens</div>
            {topRoutes.length ? (
              <ResponsiveContainer width="100%" height={Math.max(240, topRoutes.length * 38)} debounce={0}>
                <BarChart data={topRoutes} layout="vertical" margin={{ left: 8, right: 16 }} accessibilityLayer>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: TICK }} stroke={TICK} />
                  <YAxis type="category" dataKey="label" width={160} tick={{ fontSize: 10, fill: TICK }} stroke={TICK} />
                  <Tooltip content={<VisitsTooltip />} isAnimationActive={false} cursor={false} />
                  <Bar dataKey="visits" name="Visits" fill="#43c08c" fillOpacity={0.85} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="grid h-[200px] place-items-center text-sm text-[#829889]">No page or screen totals in this period.</div>}
          </article>
        </div>
      )}
    </div>
  );
}
