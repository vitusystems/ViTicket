import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { BarChart3, PieChart as PieChartIcon, RefreshCw, TrendingUp } from 'lucide-react';
import { getGetAdminPerformanceQueryKey, useGetAdminPerformance } from '@workspace/api-client-react';
import type { AdminPerformanceCategory } from '@workspace/api-client-react';
import { ErrorState, Sk } from '@/components/layout';

const PALETTE = ['#0079F2', '#795EFF', '#009118', '#ec4899', '#F59E0B'];
const GRID = 'rgba(255,255,255,0.08)';
const TICK = '#829889';
const number = new Intl.NumberFormat('en-UG');

function localDayLabel(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('en-UG', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

function DarkTooltip({ active, payload, label }: TooltipProps<number, string>) {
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

function pieData(categories: AdminPerformanceCategory[]) {
  const sorted = [...categories].sort((a, b) => b.paidTickets - a.paidTickets);
  const leading = sorted.slice(0, 5).map((item) => ({ name: item.category, value: item.paidTickets }));
  const otherCount = sorted.slice(5).reduce((sum, item) => sum + item.paidTickets, 0);
  if (otherCount > 0) leading.push({ name: 'Other', value: otherCount });
  return leading;
}

export function AdminPerformance() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const params = { days };
  const performance = useGetAdminPerformance(params, {
    query: {
      enabled: true,
      queryKey: getGetAdminPerformanceQueryKey(params),
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  });

  if (performance.isError) return <ErrorState message="Performance data could not be loaded." onRetry={() => void performance.refetch()} />;
  if (performance.isLoading || !performance.data) {
    return <div className="grid gap-4 xl:grid-cols-2" aria-label="Loading performance charts"><Sk className="h-[320px] rounded-lg" /><Sk className="h-[320px] rounded-lg" /><Sk className="h-[320px] rounded-lg xl:col-span-2" /></div>;
  }

  const hasSales = performance.data.daily.some((item) => item.paidTickets > 0);
  const daily = performance.data.daily.map((item) => ({ ...item, label: localDayLabel(item.date) }));
  const categories = pieData(performance.data.categories);
  const events = [...performance.data.events].reverse();

  return (
    <div className="space-y-4" data-testid="panel-admin-performance">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[#829889]">Verified paid tickets · last {days} days · East Africa time</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="group" aria-label="Performance date range">
            {([7, 30, 90] as const).map((range) => <button key={range} type="button" onClick={() => setDays(range)} aria-pressed={days === range} className={`h-8 rounded-md border px-2.5 text-xs ${days === range ? 'border-[#386447] bg-[#173322] text-[#dce8df]' : 'border-[#24372b] text-[#829889] hover:text-[#e7efe9]'}`} data-testid={`button-performance-range-${range}`}>{range}d</button>)}
          </div>
          <button type="button" onClick={() => void performance.refetch()} disabled={performance.isFetching} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#24372b] px-2.5 text-xs text-[#a6b8ac] hover:text-[#e7efe9] disabled:opacity-50" data-testid="button-refresh-admin-performance">
            <RefreshCw className={`h-3.5 w-3.5 ${performance.isFetching ? 'animate-spin' : ''}`} />Refresh
          </button>
        </div>
      </div>

      {!hasSales ? (
        <div className="rounded-lg border border-[#1b2b21] bg-[#101c15] px-5 py-10 text-center text-sm text-[#829889]" data-testid="state-empty-admin-performance">
          Verified ticket sales will appear in these charts after the first paid order.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <article className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5 xl:col-span-2" data-testid="chart-admin-ticket-trend">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><TrendingUp className="h-4 w-4 text-[#61A9BD]" />Paid tickets over time</div>
            <ResponsiveContainer width="100%" height={280} debounce={0}>
              <LineChart data={daily} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: TICK }} stroke={TICK} interval={4} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: TICK }} stroke={TICK} />
                <Tooltip content={<DarkTooltip />} isAnimationActive={false} cursor={{ stroke: TICK, strokeDasharray: '3 3' }} />
                <Line type="linear" dataKey="paidTickets" name="Paid tickets" stroke={PALETTE[0]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </article>

          <article className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5" data-testid="chart-admin-event-sales">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><BarChart3 className="h-4 w-4 text-[#795EFF]" />Tickets by event</div>
            {events.length ? (
              <ResponsiveContainer width="100%" height={280} debounce={0}>
                <BarChart data={events} layout="vertical" margin={{ left: 4, right: 12 }} accessibilityLayer>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: TICK }} stroke={TICK} />
                  <YAxis type="category" dataKey="title" width={110} tick={{ fontSize: 10, fill: TICK }} stroke={TICK} tickFormatter={(title: string) => title.length > 19 ? `${title.slice(0, 18)}…` : title} />
                  <Tooltip content={<DarkTooltip />} isAnimationActive={false} cursor={false} />
                  <Bar dataKey="paidTickets" name="Paid tickets" fill={PALETTE[0]} fillOpacity={0.85} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="grid h-[280px] place-items-center text-sm text-[#829889]">No event sales in this period.</div>}
          </article>

          <article className="rounded-lg border border-[#1b2b21] bg-[#101c15] p-4 md:p-5" data-testid="chart-admin-category-share">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><PieChartIcon className="h-4 w-4 text-[#009118]" />Tickets by category</div>
            {categories.length ? (
              <>
                <ResponsiveContainer width="100%" height={250} debounce={0}>
                  <PieChart accessibilityLayer>
                    <Pie data={categories} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={96} cornerRadius={2} paddingAngle={2} isAnimationActive={false} stroke="none">
                      {categories.map((entry, index) => <Cell key={entry.name} fill={PALETTE[index % PALETTE.length]} />)}
                    </Pie>
                    <Tooltip content={<DarkTooltip />} isAnimationActive={false} />
                    <Legend verticalAlign="bottom" height={36} formatter={(value) => <span className="text-xs text-[#a6b8ac]">{value}</span>} />
                  </PieChart>
                </ResponsiveContainer>
                <p className="text-center text-[11px] text-[#829889]">Share of verified paid ticket quantity</p>
              </>
            ) : <div className="grid h-[280px] place-items-center text-sm text-[#829889]">No category sales in this period.</div>}
          </article>
        </div>
      )}
    </div>
  );
}
