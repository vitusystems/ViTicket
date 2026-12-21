---
name: Ticket fees and organizer settlement
description: Viticket's registration fee, ticket commission, and organizer share.
---

The one-time UGX 50,000 organizer activation fee belongs to viticket and is separate from ticket revenue. Admins may reduce that fee per application; UGX 0 means waived, not paid, and sends the application to review. Record each amount change with the admin and timestamp, and do not change a fee while its payment is active. Ticket service fees default to 6% but admins may set an organizer-specific rate from 0% to 6%, in 0.01% increments; 0% waives the fee. Deduct it from the ticket sale after discounts, never add it to the buyer's total, and give the organizer the remainder. Snapshot the rate on each reservation so existing holds and paid sales keep their original allocation after an admin adjustment. The user wants both automatic and manual organizer payouts through Nylon Pay, not MarzPay; both payout paths must use the mobile-money number that paid the activation fee and must never use the same ticket proceeds twice. Never report a transfer as paid until the provider confirms it.

**Why:** The user specified the separate activation fee and ticket-fee split, then asked admins to adjust or waive ticket fees while preserving the correct share for each sale.

**How to apply:** Calculate the buyer charge as ticket subtotal minus discount; calculate the service fee using the organizer's snapshotted rate; calculate organizer proceeds as the remaining sale amount. Keep the activation fee outside ticket accounting and never report an unverified transfer as paid. For activation-fee adjustments, accept only a lower amount, record an audit entry, and keep waived distinct from paid throughout payment and review flows.
