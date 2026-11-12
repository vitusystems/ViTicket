import { useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Ticket as TicketIcon, Printer, UserRoundPen, Undo2, Timer, CheckCircle2, Download } from 'lucide-react';
import { useListOrders, getListOrdersQueryKey, useTransferTicket, useRequestRefund } from '@workspace/api-client-react';
import type { Order, Ticket } from '@workspace/api-client-react';
import { EmptyState, ErrorState, PageHeader, Sk } from '@/components/layout';
import { EventImage } from '@/components/event-card';
import { QR } from '@/components/qr';
import { TravelSummary } from '@/components/travel-bits';
import { duration, travelImage, ugDate, ugTime } from '@/lib/travel';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { errMsg, eventDate, eventTime, refreshAll, ugx, useNow, usePageMeta } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';
import { downloadTicketPdf } from '@/lib/ticket-pdf';

const STATUS: Record<string, { label: string; cls: string }> = {
  held: { label: 'On hold', cls: 'text-amber-300 border-amber-300/30' },
  confirmed: { label: 'Confirmed', cls: 'text-[#22C35D] border-[#22C35D]/40' },
  expired: { label: 'Expired', cls: 'text-[#7E9A88] border-[#2a3a30]' },
  refund_requested: { label: 'Refund requested', cls: 'text-[#f0b27a] border-[#f0b27a]/35' },
};

export default function Tickets() {
  usePageMeta('My tickets', 'Your confirmed tickets for events and travel.');
  const orders = useListOrders({ query: { queryKey: getListOrdersQueryKey(), refetchInterval: 20000 } });
  const [transfer, setTransfer] = useState<Ticket | null>(null);
  const [refund, setRefund] = useState<Order | null>(null);
  const now = useNow();
  const { toast } = useToast();

  const list = [...(orders.data ?? [])].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const held = list.filter((o) => o.status === 'held' && new Date(o.expiresAt).getTime() > now);
  const active = list.filter((o) => o.status === 'confirmed' || o.status === 'refund_requested');
  const past = list.filter((o) => o.status === 'expired' || (o.status === 'held' && new Date(o.expiresAt).getTime() <= now));

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Wallet" title="My tickets" sub="Tickets are linked to your account and issued only after payment is verified." action={active.length > 0 ? <button className="vt-btn vt-ghost no-print" onClick={() => window.print()} data-testid="button-print"><Printer className="w-4 h-4" />Print</button> : undefined} />

      <div className="mt-8 space-y-10">
        {orders.isLoading ? (
          <div className="space-y-4"><Sk className="h-48 w-full rounded-xl" /><Sk className="h-48 w-full rounded-xl" /></div>
        ) : orders.isError ? (
          <ErrorState message={errMsg(orders.error)} onRetry={() => orders.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState icon={<TicketIcon className="w-6 h-6" />} title="No tickets yet" body="Your confirmed tickets will appear here after payment is verified." action={<Link href="/events" className="vt-btn vt-primary">Find something to do</Link>} />
        ) : (
          <>
            {held.length > 0 && (
              <section className="no-print">
                <h2 className="vt-label mb-3">Finish booking</h2>
                <div className="space-y-3">
                  {held.map((o) => {
                    const left = new Date(o.expiresAt).getTime() - now;
                    return (
                      <Link key={o.id} href={`/checkout/${o.id}`} className="flex items-center gap-4 rounded-xl border border-amber-300/25 bg-amber-300/[.05] p-4 hover:bg-amber-300/[.08] transition-colors" data-testid={`link-resume-${o.id}`}>
                        <Timer className="w-5 h-5 text-amber-300" />
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold truncate">{o.eventTitle}</div>
                          <div className="text-xs text-[#7E9A88]">{o.quantity} x {o.tier} · {ugx(o.total)}</div>
                        </div>
                        <span className="font-mono text-amber-300 tabular-nums">{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</span>
                        <span className="vt-btn vt-primary h-9 text-xs">Resume</span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {active.length > 0 && (
              <section>
                <h2 className="vt-label mb-3 no-print">Upcoming</h2>
                <div className="space-y-6">
                  {active.map((o) => (
                    <div key={o.id} className="vt-surface overflow-hidden print-ticket" data-testid={`order-${o.id}`}>
                      <div className="flex gap-4 p-4 md:p-5 items-center border-b border-[#1a2b21]">
                        <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 no-print"><EventImage src={o.travel ? travelImage(o.travel, o.eventImage) : o.eventImage} alt={o.eventTitle} /></div>
                        <div className="flex-1 min-w-0">
                          <Link href={o.travel ? `/travel/${o.eventId}` : `/events/${o.eventId}`} className="font-bold text-lg leading-snug hover:text-[#22C35D]">{o.eventTitle}</Link>
                          {o.travel ? (
                            <div className="text-sm text-[#7E9A88]" data-testid={`text-departure-${o.id}`}>Departs {ugDate(o.eventDate, { weekday: 'short', day: 'numeric', month: 'long' })} · {ugTime(o.eventDate)} Uganda time · {duration(o.travel.durationMinutes)}</div>
                          ) : (
                            <div className="text-sm text-[#7E9A88]">{eventDate(o.eventDate, { weekday: 'short', day: 'numeric', month: 'long' })} · {eventTime(o.eventDate)} · {o.venue}</div>
                          )}
                        </div>
                        <span className={`text-[11px] font-semibold rounded-full border px-2.5 py-1 ${STATUS[o.status]?.cls}`} data-testid={`status-order-${o.id}`}>{STATUS[o.status]?.label}</span>
                      </div>
                      {o.travel && (
                        <div className="px-4 md:px-5 py-4 border-b border-[#1a2b21] bg-[#0f1a14]" data-testid={`travel-summary-${o.id}`}>
                          <TravelSummary travel={o.travel} seats={o.seats} quantity={o.quantity} />
                        </div>
                      )}
                      <div className="divide-y divide-dashed divide-[#213528]">
                        {o.tickets.map((t) => (
                          <div key={t.id} className="flex flex-col sm:flex-row gap-5 p-4 md:p-5 items-start sm:items-center print-ticket" data-testid={`ticket-${t.id}`}>
                            <div className="flex flex-col items-center gap-1.5">
                              <QR value={t.code} size={120} />
                              {(t.travel || o.travel) && <span className="text-[10px] font-bold uppercase tracking-[.14em] text-amber-300" data-testid={`label-travel-pass-${t.id}`}>Travel pass</span>}
                            </div>
                            <div className="flex-1 min-w-0 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                              <div><div className="vt-label mb-0.5">Name</div><div className="font-semibold truncate" data-testid={`text-attendee-${t.id}`}>{t.attendeeName}</div></div>
                              <div><div className="vt-label mb-0.5">{t.seat ? 'Seat' : 'Tier'}</div><div className="font-semibold">{t.seat ? `${t.seat} · ${t.tier}` : t.tier}</div></div>
                              <div><div className="vt-label mb-0.5">Code</div><div className="font-mono text-[#9bd8ad]" data-testid={`text-code-${t.id}`}>{t.code}</div></div>
                              <div><div className="vt-label mb-0.5">{o.travel ? 'Boarding' : 'Door'}</div>{t.checkedIn ? <span className="text-[#22C35D] font-semibold flex items-center gap-1"><CheckCircle2 className="w-4 h-4" />{o.travel ? 'Boarded' : 'Checked in'}</span> : <span className="text-[#B9CCBF]">Not yet scanned</span>}</div>
                            </div>
                            {o.status === 'confirmed' && !t.checkedIn && (
                              <button className="vt-btn vt-ghost h-9 text-xs no-print" onClick={() => setTransfer(t)} data-testid={`button-transfer-${t.id}`}><UserRoundPen className="w-4 h-4" />Transfer</button>
                            )}
                            {o.status === 'confirmed' && (
                              <button
                                className="vt-btn vt-ghost h-9 text-xs no-print"
                                onClick={() => void downloadTicketPdf(t, o).catch(() => toast({ title: 'Could not download ticket', description: 'Please try again.', variant: 'destructive' }))}
                                data-testid={`button-download-ticket-${t.id}`}
                              >
                                <Download className="w-4 h-4" />PDF ticket
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-5 py-3 bg-[#0e1813] text-xs text-[#7E9A88]">
                        <span>Order {o.id.slice(0, 8)} · {ugx(o.total)}</span>
                        {o.status === 'confirmed' && (
                          <button className="text-[#f0857a] font-semibold flex items-center gap-1 hover:underline no-print" onClick={() => setRefund(o)} data-testid={`button-refund-${o.id}`}><Undo2 className="w-3.5 h-3.5" />Request refund</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {past.length > 0 && (
              <section className="no-print">
                <h2 className="vt-label mb-3">Expired holds</h2>
                <div className="space-y-2">
                  {past.map((o) => (
                    <div key={o.id} className="flex items-center gap-3 rounded-lg border border-[#16241c] px-4 py-3 text-sm text-[#7E9A88]">
                      <span className="flex-1 truncate">{o.eventTitle} · {o.quantity} x {o.tier}</span>
                      <Link href={o.travel ? `/travel/${o.eventId}` : `/events/${o.eventId}`} className="text-[#22C35D] font-semibold">Try again</Link>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <TransferDialog ticket={transfer} onClose={() => setTransfer(null)} />
      <RefundDialog order={refund} onClose={() => setRefund(null)} />
    </div>
  );
}

function TransferDialog({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const m = useTransferTicket();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const valid = name.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <Dialog open={!!ticket} onOpenChange={(o) => { if (!o) { onClose(); setName(''); setEmail(''); } }}>
      <DialogContent className="bg-[#111D17] border-[#213528] sm:rounded-xl">
        <DialogHeader>
          <DialogTitle className="text-xl">Transfer this ticket</DialogTitle>
          <DialogDescription className="text-[#7E9A88]">Updates the attendee name on ticket {ticket?.code}. The recipient must have a viticket account with a verified email.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          if (!ticket || !valid) return;
          m.mutate({ id: ticket.id, data: { name: name.trim(), email: email.trim() } }, {
            onSuccess: () => { refreshAll(qc); toast({ title: 'Ticket transferred', description: `Now in ${name.trim()}'s name.` }); onClose(); setName(''); setEmail(''); },
            onError: (e) => toast({ title: 'Transfer failed', description: errMsg(e), variant: 'destructive' }),
          });
        }}>
          <div><label className="vt-label">Recipient name</label><input className="vt-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Okello Brian" data-testid="input-transfer-name" /></div>
          <div><label className="vt-label">Recipient email</label><input className="vt-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="brian@example.com" data-testid="input-transfer-email" /></div>
          <button className="vt-btn vt-primary w-full" disabled={!valid || m.isPending} data-testid="button-confirm-transfer">{m.isPending ? 'Updating...' : 'Update attendee'}</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RefundDialog({ order, onClose }: { order: Order | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const m = useRequestRefund();
  const [reason, setReason] = useState('');
  return (
    <Dialog open={!!order} onOpenChange={(o) => { if (!o) { onClose(); setReason(''); } }}>
      <DialogContent className="bg-[#111D17] border-[#213528] sm:rounded-xl">
        <DialogHeader>
          <DialogTitle className="text-xl">Request a refund</DialogTitle>
          <DialogDescription className="text-[#7E9A88]">For {order?.eventTitle}. This records a request for the organizer; it does not issue a refund automatically.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          if (!order || reason.trim().length < 5) return;
          m.mutate({ id: order.id, data: { reason: reason.trim() } }, {
            onSuccess: () => { refreshAll(qc); toast({ title: 'Refund requested', description: 'The organizer will see it in their dashboard.' }); onClose(); setReason(''); },
            onError: (e) => toast({ title: 'Could not request refund', description: errMsg(e), variant: 'destructive' }),
          });
        }}>
          <div><label className="vt-label">Reason</label><textarea rows={4} className="vt-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="I can no longer make it that night." data-testid="input-refund-reason" /></div>
          <button className="vt-btn vt-danger w-full" disabled={reason.trim().length < 5 || m.isPending} data-testid="button-confirm-refund">{m.isPending ? 'Sending...' : 'Request refund'}</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
