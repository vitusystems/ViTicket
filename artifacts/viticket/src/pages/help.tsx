import { Link } from "wouter";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PageHeader } from "@/components/layout";
import { usePageMeta } from "@/lib/viticket";

const FAQ = [
  { q: "Can I buy a ticket right now?", a: "You can pay using MTN Mobile Money or Airtel Money. Ticket orders are confirmed only after the payment is verified." },
  { q: "Who can see my bookings and events?", a: "Bookings and tickets are linked to your account. Organizer tools cover only events you own. Organizers can assign event managers, box-office staff and finance users to specific events." },
  { q: "How can I become an organizer?", a: "Sign in, open Account, and switch on organizer tools. You can then create and manage your own events." },
  { q: "How will payment work?", a: "Enter your MTN Mobile Money or Airtel Money number to receive a payment prompt. A ticket is issued only after the full UGX amount is verified; never share your mobile-money PIN." },
  { q: "How are organizer payouts handled?", a: "Each ticket sale uses the service-fee rate set for that organizer. The remaining share is sent to the organizer’s verified mobile-money account when the accrued balance reaches UGX 5,000. Smaller balances carry forward." },
  { q: "Will I get notifications?", a: "Push notifications are available when enabled and you opt in from your account. Email and SMS delivery are not available." },
  { q: "What data is used for live visitor counts?", a: "ViTicket uses a temporary browser-session identifier and, when you are signed in, your account ID to count active visitors. Presence expires after two minutes; the app does not store browsing history or IP addresses for these counts." },
  { q: "How are site and app visits counted?", a: "ViTicket counts page and screen visits separately for the website and mobile app. A random browser or app-install identifier is hashed before storage to count unique visitors; route totals are aggregated separately, not linked to that identifier or your account. IP addresses are not stored for visit analytics, and records older than 400 days are removed." },
  { q: "What does verified identity mean?", a: "A verified ticket is linked to a viticket account with a verified email address. It does not mean government ID or legal identity verification." },
  { q: "Can I add tickets to Apple or Google Wallet?", a: "Wallet passes are not available yet. You can print or save a ticket page from your browser." },
  { q: "How do refunds work?", a: "Refund requests can be recorded for an eligible order, but they are not paid automatically. Contact the event organizer for the refund status." },
  { q: "Can the door scanner work offline?", a: "Organizers can prepare a signed ticket list while online. Assigned staff can scan it offline at the assigned event and gate. Offline scans are confirmed only after they sync with the server, and the list expires after 12 hours." },
  { q: "Can I book travel?", a: "Bus, shared-taxi and guided-tour bookings are coming soon. Travel seats cannot be reserved or paid for yet." },
];

export default function Help() {
  usePageMeta("Help", "Answers about viticket tickets, events, payments and travel.");
  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Help" title="Straight answers" sub="Answers about payments, tickets, account access, and travel." />
      <Accordion type="single" collapsible className="mt-10 vt-surface px-5">
        {FAQ.map((item, index) => (
          <AccordionItem key={item.q} value={`q${index}`} className="border-[#1a2b21]">
            <AccordionTrigger className="text-left text-base font-semibold hover:no-underline hover:text-[#22C35D]" data-testid={`faq-${index}`}>{item.q}</AccordionTrigger>
            <AccordionContent className="text-[#B9CCBF] leading-relaxed">{item.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <div className="mt-10 flex flex-wrap gap-2">
        <Link href="/events" className="vt-btn vt-primary">Browse events</Link>
        <Link href="/organizer" className="vt-btn vt-ghost">Organizer tools</Link>
        <Link href="/documentation" className="vt-btn vt-ghost">Full documentation</Link>
      </div>
    </div>
  );
}
