import { Link } from "wouter";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PageHeader } from "@/components/layout";
import { usePageMeta } from "@/lib/viticket";

const FAQ = [
  { q: "Can I buy a ticket right now?", a: "ViTicket uses Nylon Pay for mobile-money checkout. Ticket orders are confirmed only after Nylon Pay verifies the payment." },
  { q: "Who can see my bookings and events?", a: "Bookings and tickets are linked to your account. Organizer tools cover only events you own. Organizers can assign event managers, box-office staff and finance users to specific events." },
  { q: "How can I become an organizer?", a: "Sign in, open Account, and switch on organizer tools. You can then create and manage your own events." },
  { q: "How will payment work?", a: "Nylon Pay handles mobile-money collections. A ticket is issued only after the full UGX amount is verified; never share your mobile-money PIN." },
  { q: "How are organizer payouts handled?", a: "Each ticket sale uses the service-fee rate set for that organizer. Nylon Pay sends the remaining share to the verified organizer mobile-money account when the accrued balance reaches UGX 5,000. Smaller balances carry forward." },
  { q: "Will I get notifications?", a: "Push notifications are available when enabled and you opt in from your account. Email and SMS delivery are not available." },
  { q: "What data is used for live visitor counts?", a: "ViTicket uses a temporary browser-session identifier and, when you are signed in, your account ID to count active visitors. Presence expires after two minutes; the app does not store browsing history or IP addresses for these counts." },
  { q: "What does verified identity mean?", a: "A verified ticket is linked to a viticket account with a verified email address. It does not mean government ID or legal identity verification." },
  { q: "Can I add tickets to Apple or Google Wallet?", a: "Wallet passes are not available yet. You can print or save a ticket page from your browser." },
  { q: "How do refunds work?", a: "Refund requests can be recorded for an eligible order, but they are not paid automatically. Contact the event organizer for the refund status." },
  { q: "Can the door scanner work offline?", a: "Organizers can prepare a signed ticket list while online. Assigned staff can scan it offline at the assigned event and gate. Offline scans are confirmed only after they sync with the server, and the list expires after 12 hours." },
  { q: "Can I book travel?", a: "Bus, shared-taxi and guided-tour bookings are coming soon. Travel seats cannot be reserved or paid for yet." },
];

const CURRENT_LIMITS = [
  "Production checkout requires live Nylon Pay credentials",
  "Bus, taxi and tour bookings are coming soon",
  "Email and SMS notifications are not available",
  "Organizer payouts require a verified Nylon Pay phone and UGX 5,000 balance",
  "Apple and Google Wallet passes are not available",
  "Venue seating uses the A1–H10 grid",
];

export default function Help() {
  usePageMeta("Help", "Answers about viticket tickets, events, payments and travel.");
  return (
    <div className="mx-auto max-w-4xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Help" title="Straight answers" sub="Payment and ticket availability, account access, and current service limits." />
      <Accordion type="single" collapsible className="mt-10 vt-surface px-5">
        {FAQ.map((item, index) => (
          <AccordionItem key={item.q} value={`q${index}`} className="border-[#1a2b21]">
            <AccordionTrigger className="text-left text-base font-semibold hover:no-underline hover:text-[#22C35D]" data-testid={`faq-${index}`}>{item.q}</AccordionTrigger>
            <AccordionContent className="text-[#B9CCBF] leading-relaxed">{item.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <section className="mt-12 rounded-xl border border-amber-300/25 bg-amber-300/[.04] p-6 md:p-8">
        <div className="vt-eyebrow !text-amber-300">Current availability</div>
        <h2 className="vt-h2 mt-2">Some services are not connected yet</h2>
        <ul className="mt-5 grid sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm text-[#e8dcb8]">
          {CURRENT_LIMITS.map((item) => (
            <li key={item} className="flex gap-2.5"><span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-amber-300/80 shrink-0" />{item}</li>
          ))}
        </ul>
      </section>

      <div className="mt-10 flex flex-wrap gap-2">
        <Link href="/events" className="vt-btn vt-primary">Browse events</Link>
        <Link href="/organizer" className="vt-btn vt-ghost">Organizer tools</Link>
        <Link href="/documentation" className="vt-btn vt-ghost">Full documentation</Link>
      </div>
    </div>
  );
}
