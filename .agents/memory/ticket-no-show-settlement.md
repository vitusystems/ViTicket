---
name: Unused-ticket proceeds
description: ViTicket's rule for paid tickets that were not checked in and buyer-directed proceeds.
---
Paid ticket proceeds remain held when a ticket is not checked in. After the event's 24-hour check-in window closes, the buyer can release the organizer's share; otherwise, send the full amount paid back to the buyer's checkout mobile-money number 30 days after the event. Failed or uncertain transfers remain held. Do not use an account-profile number as a fallback; older tickets without a saved checkout number require the buyer to add one. Previously transferred organizer shares cannot be reversed, and account deletion must not erase unresolved ticket proceeds.

**Why:** The user set this buyer-protection policy to prevent organizers withdrawing money owed back to ticket holders.

**How to apply:** Keep attendee settlement, organizer payout, refund callbacks, and account deletion aligned with this rule. Preserve the existing fee snapshot for the organizer share, and use the checkout destination for full no-show returns.

Account deletion starts with a user request in the Danger Zone and requires an administrator to complete it. Keep the request audit record after deletion, and leave requests pending while payments, payouts, or held ticket proceeds remain unresolved.

**Why:** The user requires admin review before account and ticket data are permanently removed.

**How to apply:** Do not restore immediate self-service deletion. Complete deletion and mark its audit record in the same database transaction after all existing safeguards pass.
