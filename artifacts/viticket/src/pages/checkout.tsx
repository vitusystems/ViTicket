import { useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Timer, AlertTriangle, ArrowLeft, Info, Smartphone, FlaskConical, Check } from 'lucide-react';
import { useListOrders, getListOrdersQueryKey, useCompleteDemoOrder, useGetPaymentConfig, usePayWithMarzpay } from '@workspace/api-client-react';
import { EventImage } from '@/components/event-card';
import { EmptyState, ErrorState, Sk } from '@/components/layout';
import { TravelSummary } from '@/components/travel-bits';
import { duration, travelImage, ugDate, ugTime } from '@/lib/travel';
import { errMsg, eventDate, eventTime, refreshAll, ugx, useNow, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

export default function Checkout() {
  usePageMeta('Checkout', 'Finish your demo booking.');
  const { id = '' } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const now = useNow();
  const orders = useListOrders({ query: { queryKey: getListOrdersQueryKey(), refetchInterval: 20000 } });
  const complete = useCompleteDemoOrder();
  const payCfg = useGetPaymentConfig();
  const marz = usePayWithMarzpay();
  const [method, setMethod] = useState<'demo' | 'marzpay'>('demo');
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (orders.isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 md:px-8 pt-10 grid md:grid-cols-[1fr_380px] gap-8">
        <div className="space-y-4"><Sk className="h-10 w-1/2" /><Sk className="h-12 w-full" /><Sk className="h-12 w-full" /><Sk className="h-12 w-full" /></div>
        <Sk className="h-80 rounded-xl" />
      </div>
    );
  }
  if (orders.isError) return <div className="mx-auto max-w-xl px-4 pt-16"><ErrorState message={errMsg(orders.error)} onRetry={() => orders.refetch()} /></div>;

  const order = orders.data?.find((o) => o.id === id);
  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-16">
        <EmptyState icon={<AlertTriangle className="w-6 h-6" />} title="We can't find that hold" body="It may belong to another browser's demo workspace, or it was never created." action={<Link href="/events" className="vt-btn vt-primary">Find an event</Link>} />
      </div>
    );
  }
  if (order.status === 'confirmed' || order.status === 'refund_requested') {
    return (
      <div className="mx-auto max-w-xl px-4 pt-16">
        <EmptyState icon={<ShieldCheck className="w-6 h-6" />} title="This booking is already confirmed" body="Your demo tickets are waiting in My tickets." action={<Link href="/tickets" className="vt-btn vt-primary">Go to my tickets</Link>} />
      </div>
    );
  }

  const tr = order.travel;
  const backHref = tr ? `/travel/${order.eventId}` : `/events/${order.eventId}`;
  const left = Math.max(0, new Date(order.expiresAt).getTime() - now);
  const expired = order.status === 'expired' || left <= 0;
  const mm = String(Math.floor(left / 60000)).padStart(2, '0');
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  const pct = Math.min(100, (left / 600000) * 100);

  const marzReady = !!payCfg.data?.configured;
  const pending = complete.isPending || marz.isPending;

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Enter the name for the tickets.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
    const ph = form.phone.replace(/[\s-]/g, '');
    if (method === 'marzpay' ? !/^(\+?256|0)7\d{8}$/.test(ph) : ph.length < 7) e.phone = method === 'marzpay' ? 'Use a Ugandan mobile number: +256 7XX XXX XXX or 07XX XXX XXX.' : 'Enter a phone number, e.g. +256 772 123456.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;
    const vars = { id: order.id, data: { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() } };
    const opts = {
      onSuccess: () => {
        refreshAll(qc);
        toast({ title: method === 'marzpay' ? 'Sandbox payment confirmed' : 'Demo booking confirmed', description: 'Your QR tickets are ready in My tickets.' });
        navigate('/tickets');
      },
      onError: (e: unknown) => toast({ title: method === 'marzpay' ? 'MarzPay test payment failed' : 'Could not confirm', description: errMsg(e), variant: 'destructive' as const }),
    };
    if (method === 'marzpay') {
      if (!marzReady) return;
      marz.mutate(vars, opts);
    } else complete.mutate(vars, opts);
  };

  const field = (k: 'name' | 'email' | 'phone', label: string, type: string, ph: string, ac: string) => (
    <div>
      <label className="vt-label" htmlFor={k}>{label}</label>
      <input id={k} type={type} autoComplete={ac} className="vt-input" placeholder={ph} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`input-${k}`} disabled={expired} />
      {errors[k] && <div className="text-xs text-[#f0857a] mt-1.5">{errors[k]}</div>}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-12">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-[#7E9A88] hover:text-[#E7EFE9]" data-testid="link-back-event"><ArrowLeft className="w-4 h-4" />{tr ? 'Back to trip' : 'Back to event'}</Link>

      <div className={`mt-5 relative overflow-hidden rounded-xl border p-4 flex items-center gap-4 ${expired ? 'border-[#4a2420] bg-[#1d1210]' : 'border-[#2a4d33] bg-[#132a1a]'}`} data-testid="status-hold">
        <Timer className={`w-5 h-5 shrink-0 ${expired ? 'text-[#f0857a]' : 'text-[#22C35D]'}`} />
        <div className="flex-1 text-sm">
          {expired ? <span>This hold has expired and the tickets went back on sale.</span> : <span>We're holding your tickets. Finish within the time shown or they return to sale.</span>}
        </div>
        {!expired && <span className="font-mono text-2xl font-bold tabular-nums text-[#22C35D]" data-testid="text-countdown">{mm}:{ss}</span>}
        {!expired && <div className="absolute bottom-0 left-0 h-[2px] bg-[#22C35D] shadow-[0_0_10px_#22C35D] transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />}
      </div>

      <div className="grid md:grid-cols-[1fr_380px] gap-8 mt-8">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-[-0.03em]">{tr ? "Who's travelling?" : "Who's going?"}</h1>
            <p className="text-sm text-[#7E9A88] mt-2">Tickets will carry this name. Details stay in this demo workspace; nothing is emailed or texted.</p>
          </div>
          {field('name', 'Full name', 'text', 'Nakato Sarah', 'name')}
          {field('email', 'Email', 'email', 'nakato@example.com', 'email')}
          {field('phone', 'Phone', 'tel', '+256 772 123456', 'tel')}

          <div>
            <div className="vt-label">How to finish</div>
            <div className="grid sm:grid-cols-2 gap-2">
              <button type="button" onClick={() => setMethod('marzpay')} data-testid="button-method-marzpay" className={`relative text-left rounded-lg border p-4 transition-all active:scale-[.98] ${method === 'marzpay' ? 'border-[#22C35D] bg-[#1E3A24]' : 'border-[#213528] hover:border-[#2f5a3a]'}`}>
                {method === 'marzpay' && <Check className="absolute top-3 right-3 w-4 h-4 text-[#22C35D]" />}
                <Smartphone className="w-5 h-5 text-[#22C35D]" />
                <div className="mt-2 text-sm font-semibold">MarzPay mobile money</div>
                <div className="text-[11px] text-[#7E9A88] mt-0.5">MTN Mobile Money · Airtel Money</div>
                <span className="mt-2 inline-block text-[10px] font-bold uppercase tracking-widest rounded-full px-2 py-0.5 border border-amber-300/40 text-amber-300">Sandbox</span>
              </button>
              <button type="button" onClick={() => setMethod('demo')} data-testid="button-method-demo" className={`relative text-left rounded-lg border p-4 transition-all active:scale-[.98] ${method === 'demo' ? 'border-[#22C35D] bg-[#1E3A24]' : 'border-[#213528] hover:border-[#2f5a3a]'}`}>
                {method === 'demo' && <Check className="absolute top-3 right-3 w-4 h-4 text-[#22C35D]" />}
                <FlaskConical className="w-5 h-5 text-[#22C35D]" />
                <div className="mt-2 text-sm font-semibold">Demo booking</div>
                <div className="text-[11px] text-[#7E9A88] mt-0.5">Skip payment entirely</div>
              </button>
            </div>
            {method === 'marzpay' && (
              <div className="mt-3 rounded-lg border border-[#213528] bg-[#0e1813] p-4 text-sm" data-testid="status-payment-config">
                {payCfg.isLoading ? (
                  <div className="h-4 w-2/3 rounded bg-[#132219] vt-pulse" />
                ) : payCfg.isError ? (
                  <div className="text-[#f0857a]">Could not check payment setup. <button type="button" className="underline" onClick={() => payCfg.refetch()}>Retry</button></div>
                ) : marzReady ? (
                  <div className="text-[#B9CCBF] leading-relaxed"><span className="text-[#22C35D] font-semibold">MarzPay sandbox connected.</span> A test prompt goes to the number above. Sandbox mode only: no real money is charged. {payCfg.data?.message}</div>
                ) : (
                  <div className="text-[#e8dcb8] leading-relaxed"><span className="text-amber-300 font-semibold">Setup needed.</span> MarzPay sandbox credentials have not been added yet, so test payments are off. {payCfg.data?.message} Use Demo booking meanwhile.</div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-amber-400/25 bg-amber-400/[.06] p-4 flex gap-3 text-sm" data-testid="notice-demo">
            <Info className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="text-[#e8dcb8] leading-relaxed">
              <strong className="text-amber-200">Demo booking.</strong> No money will be charged. MarzPay runs in sandbox (test) mode only; live payments are not enabled. The tickets you get are for trying the app only and are <strong>not valid for admission</strong> at any real event{tr ? ', and boarding passes are not valid for any real journey. Travel operators shown are fictional' : ''}.
            </div>
          </div>

          {expired ? (
            <Link href={backHref} className="vt-btn vt-primary w-full h-12" data-testid="button-start-over">Start a new hold</Link>
          ) : (
            method === 'marzpay' ? (
              <button type="submit" className="vt-btn vt-primary w-full h-12 text-[15px]" disabled={!marzReady || pending} data-testid="button-marzpay-pay">
                {marz.isPending ? 'Waiting for MarzPay sandbox...' : marzReady ? 'Test MarzPay payment' : 'MarzPay setup needed'}
              </button>
            ) : (
              <button type="submit" className="vt-btn vt-primary w-full h-12 text-[15px]" disabled={pending} data-testid="button-confirm-booking">
                {complete.isPending ? 'Confirming...' : 'Confirm demo booking'}
              </button>
            )
          )}
        </form>

        <aside className="vt-surface overflow-hidden self-start">
          <div className="h-36 relative">
            <EventImage src={tr ? travelImage(tr, order.eventImage) : order.eventImage} alt={order.eventTitle} />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111D17] to-transparent" />
          </div>
          <div className="p-5 -mt-8 relative">
            <h2 className="text-lg font-bold leading-snug">{order.eventTitle}</h2>
            {tr ? (
              <>
                <p className="text-sm text-[#7E9A88] mt-1" data-testid="text-departure">Departs {ugDate(order.eventDate, { weekday: 'long', day: 'numeric', month: 'long' })} · {ugTime(order.eventDate)} Uganda time · {duration(tr.durationMinutes)}</p>
                <div className="mt-4"><TravelSummary travel={tr} seats={order.seats} quantity={order.quantity} compact /></div>
              </>
            ) : (
              <>
                <p className="text-sm text-[#7E9A88] mt-1">{eventDate(order.eventDate, { weekday: 'long', day: 'numeric', month: 'long' })} · {eventTime(order.eventDate)}</p>
                <p className="text-sm text-[#7E9A88]">{order.venue}</p>
                {order.seats.length > 0 && <p className="mt-3 text-sm">Seats <span className="font-mono text-[#9bd8ad]">{order.seats.join(', ')}</span></p>}
              </>
            )}
            <div className="mt-4 pt-4 border-t border-dashed border-[#213528] space-y-2 text-sm text-[#B9CCBF]">
              <div className="flex justify-between"><span>{order.quantity} x {order.tier}</span><span>{ugx(order.subtotal)}</span></div>
              {order.discount > 0 && <div className="flex justify-between text-[#22C35D]"><span>Promo</span><span>- {ugx(order.discount)}</span></div>}
              <div className="flex justify-between"><span>Service fee</span><span>{ugx(order.fee)}</span></div>
              <div className="flex justify-between text-base font-bold text-[#E7EFE9] pt-2"><span>Total</span><span data-testid="text-order-total">{ugx(order.total)}</span></div>
              <div className="text-[11px] text-[#7E9A88] text-right">Shown for demonstration. Not charged.</div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
