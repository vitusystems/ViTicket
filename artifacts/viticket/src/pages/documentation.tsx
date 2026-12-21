import { Link } from 'wouter';
import {
  ArrowRight, Bell, BookOpen, ChartNoAxesCombined, CircleHelp, CreditCard,
  LockKeyhole, MapPin, ShieldCheck, Ticket, Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout';
import { usePageMeta } from '@/lib/viticket';

const sections = [
  { id: 'getting-started', label: 'Getting started' },
  { id: 'discover-events', label: 'Discover events' },
  { id: 'booking-tickets', label: 'Booking and payment' },
  { id: 'your-tickets', label: 'Your tickets' },
  { id: 'organizers', label: 'Organizer onboarding' },
  { id: 'manage-events', label: 'Create and manage events' },
  { id: 'team-checkin', label: 'Event teams and check-in' },
  { id: 'settlements', label: 'Fees and settlements' },
  { id: 'account-settings', label: 'Account and notifications' },
  { id: 'admin', label: 'Platform administration' },
  { id: 'privacy', label: 'Privacy and security' },
  { id: 'availability', label: 'Availability and limits' },
];

const featureCards = [
  { icon: Ticket, title: 'For ticket buyers', text: 'Find events, complete mobile-money checkout, then keep and download your tickets.' },
  { icon: Users, title: 'For organizers', text: 'Apply for organizer access, publish events, choose ticket tiers, and manage entry.' },
  { icon: ShieldCheck, title: 'For administrators', text: 'Review organizer applications, oversee platform activity, payments, users, events and site content.' },
];

function DocSection({ id, eyebrow, title, children }: {
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-[#1a2b21] pt-8 md:pt-10">
      <div className="vt-eyebrow">{eyebrow}</div>
      <h2 className="mt-2 text-2xl md:text-[1.75rem] font-bold tracking-tight">{title}</h2>
      <div className="mt-5 space-y-4 text-sm leading-7 text-[#B9CCBF]">{children}</div>
    </section>
  );
}

function DocList({ items }: { items: string[] }) {
  return <ul className="space-y-2.5">
    {items.map((item) => <li key={item} className="flex gap-3">
      <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#22C35D]" />
      <span>{item}</span>
    </li>)}
  </ul>;
}

export default function Documentation() {
  usePageMeta('Documentation', 'Full guide to using ViTicket for event discovery, ticket purchases, organizer tools, check-in, payouts and platform administration.');

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader
        eyebrow="ViTicket guide"
        title="Documentation"
        sub="How to discover events, buy and use tickets, manage events, and understand the tools available across the platform."
        action={<Link href="/help" className="vt-btn vt-ghost w-fit"><CircleHelp className="h-4 w-4" />Help and FAQs</Link>}
      />

      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {featureCards.map(({ icon: Icon, title, text }) => (
          <article key={title} className="vt-surface p-4 md:p-5">
            <Icon className="h-5 w-5 text-[#22C35D]" />
            <h2 className="mt-3 font-bold">{title}</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#7E9A88]">{text}</p>
          </article>
        ))}
      </div>

      <div className="mt-9 grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-24">
          <nav aria-label="Documentation contents" className="vt-surface p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#E7EFE9]">
              <BookOpen className="h-4 w-4 text-[#22C35D]" />On this page
            </div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="shrink-0 rounded-md px-2.5 py-2 text-xs text-[#91a398] hover:bg-[#14221a] hover:text-[#E7EFE9] lg:shrink"
                >
                  {section.label}
                </a>
              ))}
            </div>
          </nav>
        </aside>

        <article className="min-w-0 space-y-9 md:space-y-11">
          <DocSection id="getting-started" eyebrow="01 · Start here" title="Getting started">
            <p>ViTicket is an event discovery and ticketing service. You can browse public event listings without signing in. Create an account to book tickets, see your account-linked ticket wallet, save notification preferences, or apply to organize.</p>
            <DocList items={[
              'Use Discover or Browse events to explore current listings.',
              'Open an event page to read its details, choose an available ticket type, and share the event link.',
              'Sign in or create an account when you are ready to reserve tickets or use account features.',
            ]} />
            <p>Site navigation includes Discover, Events, Travel, Saved, Tickets, Organize, Admin, Help, and Account where those options are available for your role and sign-in status.</p>
          </DocSection>

          <DocSection id="discover-events" eyebrow="02 · Find something to do" title="Discover and share events">
            <p>The home page highlights current events and site announcements. Browse Events to search by event title, artist, venue, or other listing text, then narrow results by category, city, and date range. Available date filters include the next 7 days, next 30 days, and weekends.</p>
            <p>Save an event with its heart control to keep it in Saved on the current browser or device. Saved events are stored locally, not synchronized to your account, and can be cleared when browser data is cleared.</p>
            <p>Use Share event on an event page to open your device’s share sheet where supported, or copy a link. Shared event links include the event flyer/banner as the social preview image when a flyer is available.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href="/events" className="vt-btn vt-primary">Browse events<ArrowRight className="h-4 w-4" /></Link>
              <Link href="/saved" className="vt-btn vt-ghost">View saved events</Link>
            </div>
          </DocSection>

          <DocSection id="booking-tickets" eyebrow="03 · Buy securely" title="Choose tickets and pay">
            <p>Each organizer chooses which ticket types to offer. Listings can include Regular, VIP, VVIP, Table, or custom types such as Early Bird or Backstage. Each type has its own UGX price, and up to 12 types can be offered. Table is priced per table booking and is available for general-admission events only. Event capacity is shared across the offered types.</p>
            <p>For seated events, select an available seat from the A1–H10 seating grid before continuing. Seats already reserved or sold cannot be selected. The current seating tool supports up to 80 seats.</p>
            <p>Reserving tickets creates a temporary hold for 10 minutes. Continue to checkout and enter the MTN or Airtel mobile-money number that should receive the payment prompt. Approve the payment on your phone. Checkout checks for provider confirmation automatically; do not submit another payment while one is processing.</p>
            <div className="vt-surface flex gap-3 p-4">
              <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#22C35D]" />
              <p className="text-xs leading-relaxed text-[#B9CCBF]">Pay with MTN Mobile Money or Airtel Money. Tickets are issued only after the full amount is verified. If checkout is unavailable, no payment is taken from that page; try again later or contact the event organizer about the event.</p>
            </div>
            <p>The buyer pays the listed order total, less any discount shown at checkout. The organizer’s ViTicket service-fee rate is set by an administrator from 0% to 6% and is deducted from the sale, not added on top of the buyer’s total. Checkout shows the exact fee and organizer share for that booking.</p>
          </DocSection>

          <DocSection id="your-tickets" eyebrow="04 · After checkout" title="Find, download, transfer, or check ticket returns">
            <p>Open Tickets from the site navigation after signing in. A confirmed order displays the ticket holder, ticket type or seat, unique ticket code, QR code, event details, and check-in status. You can download a PNG image or PDF for each confirmed ticket, or print the ticket page.</p>
            <DocList items={[
              'A held booking appears as a reminder with a countdown; resume checkout before it expires.',
              'A ticket transfer changes the attendee name and requires the recipient to have an account with a verified email. Checked-in tickets cannot be transferred.',
              'A refund button records a request for the organizer. It does not automatically issue money; contact the organizer for the decision and status.',
              'For a paid ticket not checked in, its proceeds stay held. After the event check-in window closes, you can release that ticket’s organizer share or leave it held for an automatic full return 30 days after the event.',
              'Automatic no-show returns are sent as mobile-money payouts to the number used at checkout. Older bookings without a saved number require you to add a return number; it is stored encrypted and checked before payment.',
              'A release or return can show as processing while the mobile-money transfer is being confirmed. If a return fails, the money remains held and the transfer is retried; it is not released to the organizer.',
              'Ticket shares already transferred to an organizer before this policy began cannot be reversed. Unsettled older tickets are held; add a return number if the original checkout number was not saved.',
            ]} />
            <p>Free tickets can be claimed through checkout without a mobile-money payment. The ticket is still associated with the signed-in account.</p>
          </DocSection>

          <DocSection id="organizers" eyebrow="05 · Organizer access" title="Apply to become an organizer">
            <p>Sign in and open Account, then submit the organizer application. The application requires your NIN, two different active Ugandan phone numbers, an image of the front and back of your national ID, and a clear organizer photo. Accepted image formats are JPG, PNG, or WebP; each application image must be 5 MB or smaller.</p>
            <p>There is a one-time organizer activation fee of UGX 50,000, paid to ViTicket. An administrator may reduce the fee for an application, including waiving it. If a fee is due, submit the application first and then pay separately using mobile money. The application is reviewed by an administrator before organizer tools are enabled.</p>
            <p>Account shows whether the application is awaiting payment, under review, approved, or needs changes. National ID images are private and visible only to authorized ViTicket administrators during review.</p>
            <Link href="/account" className="vt-btn vt-ghost w-fit">Open Account<ArrowRight className="h-4 w-4" /></Link>
          </DocSection>

          <DocSection id="manage-events" eyebrow="06 · Organizer workspace" title="Create and manage your events">
            <p>Approved organizers can open Organize to see their own event sales, ticket totals, check-ins, refund requests, recent orders, and current listings. Organizer access is limited to events owned by that account.</p>
            <DocList items={[
              'Create or edit an event with its title, description, category, date and time, city, venue, capacity, and admission format.',
              'Choose Regular, VIP, VVIP, or Table, or add custom ticket names such as Early Bird. Set each price in whole UGX amounts; events support up to 12 types.',
              'Upload a prepared JPEG, PNG, or WebP event flyer/banner or choose a cover image. The image is used on the event page and can appear in share previews.',
              'For seated events, enable seat selection; table bookings are for general-admission events only.',
              'Use Guest list to review attendee and ticket details, and Finance to see event-level sales and the organizer share.',
            ]} />
            <p>Events with existing bookings have some details locked to protect the bookings. Capacity and ticket availability are shared across an event’s ticket types.</p>
          </DocSection>

          <DocSection id="team-checkin" eyebrow="07 · Staff and entry" title="Assign teams and check in guests">
            <p>Organizers can assign people with existing verified ViTicket accounts to a specific event. Event manager access is for the guest list; Box office access is for scanning at an assigned gate. The Finance team role is reserved for future settlement access. Organizers can remove team assignments when access is no longer needed.</p>
            <p>Organizers can also assign gate staff by verified sign-in email for one event and one named gate. Door staff use Door check-in to scan a QR code with a supported camera or enter the ticket code manually. A ticket may only be checked in once; the server confirms each online scan.</p>
            <p>For planned offline entry, prepare a signed ticket list while online. The list expires after 12 hours. Offline scans are saved on that device and remain pending until they sync and are accepted by the server. A locally saved offline scan is not final admission confirmation.</p>
          </DocSection>

          <DocSection id="settlements" eyebrow="08 · Money and fees" title="Understand fees and organizer settlements">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="vt-surface p-4">
                <div className="vt-label">Organizer activation</div>
                <div className="mt-2 text-xl font-bold">UGX 50,000 once</div>
                <p className="mt-2 text-xs leading-relaxed text-[#7E9A88]">Paid to ViTicket when applicable. An administrator may lower or waive the amount for an application.</p>
              </div>
              <div className="vt-surface p-4">
                <div className="vt-label">Ticket sale split</div>
                <div className="mt-2 text-xl font-bold">0%–6%</div>
                <p className="mt-2 text-xs leading-relaxed text-[#7E9A88]">An administrator sets each organizer’s fee rate. A 0% rate waives the ViTicket fee; otherwise the remaining sale proceeds go to the organizer.</p>
              </div>
            </div>
            <p>Organizer shares from checked-in tickets can be withdrawn manually or transferred automatically to the verified mobile-money number used for organizer activation. Both methods use the same eligible proceeds, so a share cannot be paid twice. Proceeds for a ticket that has not been checked in stay held through the event’s 24-hour check-in window. The buyer can then release its organizer share; if they do not, the full amount paid for that ticket is returned to their checkout number 30 days after the event. Held amounts are excluded from organizer withdrawals.</p>
            <p>Eligible organizer shares below UGX 5,000 carry forward. Manual withdrawals and automatic transfers require at least UGX 5,000 and use the same verified destination. A transfer in progress remains reserved until its final status is confirmed. If a return number is missing or a transfer fails, the proceeds remain held until the destination is confirmed and the return succeeds. The organizer Settlements page shows the destination, available and held balances, withdrawal type, and payout history.</p>
          </DocSection>

          <DocSection id="account-settings" eyebrow="09 · Your account" title="Account, push notifications, and deletion">
            <p>Account shows your role, organizer application, assigned gates, and event-team access. Organizers can edit their account name and organizer profile details. Verified identity documents, sign-in email, and the activation-fee phone used for withdrawals are protected from edits here. From Account you can also open your tickets, manage push notifications for this browser, and sign out.</p>
            <div className="vt-surface flex gap-3 p-4">
              <Bell className="mt-0.5 h-5 w-5 shrink-0 text-[#22C35D]" />
              <p className="text-xs leading-relaxed text-[#B9CCBF]">Push notifications require a supported browser, browser permission, and an active subscription. Email and SMS notification delivery are not available. Push settings apply to the browser/device where you enable them.</p>
            </div>
            <p>To request permanent account deletion, type DELETE in the Danger Zone. A ViTicket administrator reviews the request; your account and tickets remain available while it is pending. If completed, deletion removes the account, its tickets, events it owns and tickets for those events, organizer application and payout records, and push subscriptions. It cannot be undone. Administrators cannot complete deletion while ticket proceeds or money transfers are unresolved.</p>
          </DocSection>

          <DocSection id="admin" eyebrow="10 · Platform control" title="Administrator dashboard">
            <p>The Admin area is limited to authorized ViTicket administrators and has an additional password-protected unlock. Use Lock dashboard when you finish working with sensitive platform data. View site opens the public site separately.</p>
            <DocList items={[
              'Dashboard overview summarizes paid tickets, published events, organizers, and applications awaiting review.',
              'Live users separates active signed-in accounts from anonymous browser sessions. Counts refresh every 15 seconds, and inactive presence expires after 2 minutes.',
              'Performance provides ticket-sales line, bar, and category-share charts, plus website and app visit trends, unique visitor counts, and popular pages/screens over 7, 30, or 90 days.',
              'Payments displays recent ticket-sale and organizer activation-fee records, with paid amount and successful, pending, and failed counts, plus status filters.',
              'Users supports search and paginated account details. Admins can review account-deletion requests and permanently delete accounts after typing DELETE; requests stay pending while payments, payouts, or held ticket proceeds remain unresolved. Admins can directly assign organizer access to an existing user, bypassing identity review and waiving the one-time activation fee; active fee payments must finish first. Admins can also lower or waive application fees and set each organizer’s ticket service fee from 0% to 6%.',
              'Applications lets administrators review identity submissions and approve or decline organizer applications.',
               'Events lets administrators edit event details, hide or publish listings, and remove events from the public site. Deleted listings can be restored; ticket and payment history is kept.',
               'Homepage CMS edits public homepage text and announcements.',
            ]} />
            <p>Administrator access and the dashboard password are separate checks. Do not share either with other users.</p>
          </DocSection>

          <DocSection id="privacy" eyebrow="11 · Protect your account" title="Privacy and security">
            <DocList items={[
              'Tickets, bookings, organizer applications, and event tools are associated with signed-in accounts and their verified access.',
              'Organizers can manage only events they own. Staff permissions are scoped to assigned events and gates.',
              'National ID images are stored privately and only authorized ViTicket administrators can view them for application review.',
              'Live visitor counts use short-lived session identifiers and account IDs for signed-in users. Historical visit analytics use a random browser or app-install identifier hashed before storage; daily route totals are stored separately and are not linked to visitors or accounts. IP addresses are not stored for visit analytics, and records older than 400 days are removed.',
              'ViTicket will never ask for your mobile-money PIN. Approve payment prompts only on the phone number you entered at checkout.',
            ]} />
          </DocSection>

          <DocSection id="availability" eyebrow="12 · Service notes" title="Platform information">
            <DocList items={[
              'Bus, shared-taxi, and guided-tour booking are coming soon. Travel listings cannot currently be reserved or paid for.',
              'Email and SMS notification delivery are not available; browser push notifications can be enabled on supported devices.',
              'Apple Wallet and Google Wallet passes are not available. Download a ticket image or PDF, or print the ticket page instead.',
              'Venue seating currently uses an A1–H10 grid, with a maximum of 80 seats.',
              'Pre-event refund requests are recorded for the organizer and are not automatically paid. The 30-day automatic return applies only to paid tickets that were not checked in.',
              'Offline check-in requires an online-prepared signed list and later server synchronization.',
            ]} />
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/help" className="vt-btn vt-primary"><CircleHelp className="h-4 w-4" />Read FAQs</Link>
              <Link href="/travel" className="vt-btn vt-ghost"><MapPin className="h-4 w-4" />Travel status</Link>
              <Link href="/events" className="vt-btn vt-ghost"><ChartNoAxesCombined className="h-4 w-4" />Browse events</Link>
            </div>
          </DocSection>

          <div className="vt-surface flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-[#22C35D]" />
              <div>
                <h2 className="font-bold">Need a quick answer?</h2>
                <p className="mt-1 text-sm text-[#7E9A88]">The Help page has short answers about current payment, ticket, and travel behavior.</p>
              </div>
            </div>
            <Link href="/help" className="vt-btn vt-ghost w-fit">Open Help<ArrowRight className="h-4 w-4" /></Link>
          </div>
        </article>
      </div>
    </div>
  );
}
