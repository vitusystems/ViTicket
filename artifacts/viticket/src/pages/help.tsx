import { Link } from 'wouter';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { PageHeader } from '@/components/layout';
import { usePageMeta } from '@/lib/viticket';

const FAQ = [
  { q: 'Is this a real ticket shop?', a: 'No. viticket is a working demo. You can browse, hold seats, book, transfer and scan, but no money is charged and no ticket here admits anyone to a real event.' },
  { q: 'Who can see my bookings and events?', a: 'Sign in to book. Your bookings and tickets belong to your account. Any account can switch on organizer tools from the Account page; that lets you create and manage only your own events. Organizers can assign event managers to one guest list, box-office staff to one gate, and finance users to event totals. Everyone shares the six seeded events.' },
  { q: 'How do holds work?', a: 'When you pick tickets we reserve them for ten minutes. Leave and come back from My tickets to resume. If time runs out, the seats return to sale.' },
  { q: 'Are there promo codes?', a: 'Yes, one: VITI10 takes 10% off the ticket subtotal. The 5% service fee is worked out after the discount.' },
  { q: 'How will payment work?', a: 'Our provider is MarzPay Uganda, for MTN Mobile Money and Airtel Money. In this demo it runs in sandbox mode only: "Test MarzPay payment" sends a test request and no real money moves. Live payments are not enabled, and the server refuses live accounts. If sandbox credentials are not set up yet, that button stays disabled and you can use "Confirm demo booking" instead. There are no card fields on purpose.' },
  { q: 'Will I get notifications?', a: 'Email and SMS are not connected. You can opt in to push notifications from your account if push delivery is configured. Ticket transfers are only to existing accounts with a verified email.' },
  { q: 'What does verified identity mean?', a: 'A ticket marked verified is linked to a viticket account with a verified email address. It is not government ID or legal identity verification.' },
  { q: 'Can I add tickets to Apple or Google Wallet?', a: 'Not yet. You can print or save the ticket page from your browser.' },
  { q: 'How do refunds work?', a: 'You can request one on a confirmed booking. It marks the order and shows up for the organizer. Since nothing was charged, nothing is paid back.' },
  { q: 'Can the door scanner work offline?', a: 'Prepare a signed ticket list while online, then switch on offline mode at the assigned event and gate. Offline scans are saved on that device and are not confirmed until they sync successfully with the server. The list expires after 12 hours. For seeded example events, you can self-check only tickets booked by your account.' },
];

const NOT_CONNECTED = [
  'Live MarzPay payments and payment webhooks (sandbox testing only)',
  'Email and SMS notifications (push is opt-in when configured)',
  'Automatic organizer payouts (waiting on live MarzPay disbursement access)',
  'Apple and Google Wallet passes',
  'A venue map editor beyond the A1 to H10 grid',
];

export default function Help() {
  usePageMeta('Help', 'Honest answers about the viticket demo and what it does not do yet.');
  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Help" title="Straight answers" sub="What this demo does, and just as important, what it doesn't." />
      <Accordion type="single" collapsible className="mt-10 vt-surface px-5">
        {FAQ.map((f, i) => (
          <AccordionItem key={i} value={`q${i}`} className="border-[#1a2b21]">
            <AccordionTrigger className="text-left text-base font-semibold hover:no-underline hover:text-[#22C35D]" data-testid={`faq-${i}`}>{f.q}</AccordionTrigger>
            <AccordionContent className="text-[#B9CCBF] leading-relaxed">{f.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <section className="mt-12 rounded-xl border border-amber-300/25 bg-amber-300/[.04] p-6 md:p-8">
        <div className="vt-eyebrow !text-amber-300">First version limits</div>
        <h2 className="vt-h2 mt-2">Planned in the full system, not connected here</h2>
        <ul className="mt-5 grid sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm text-[#e8dcb8]">
          {NOT_CONNECTED.map((x) => (
            <li key={x} className="flex gap-2.5"><span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-amber-300/80 shrink-0" />{x}</li>
          ))}
        </ul>
      </section>

      <div className="mt-10 flex flex-wrap gap-2">
        <Link href="/events" className="vt-btn vt-primary">Browse events</Link>
        <Link href="/organizer" className="vt-btn vt-ghost">Try the organizer side</Link>
      </div>
    </div>
  );
}
