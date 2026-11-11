# viticket

A native-feeling event and travel ticketing website for Uganda, with discovery, reservations, organizer tools and check-in.

## Product direction

- The user named the product **viticket** and requested a website that feels native.
- The user also requested travel and tour bookings, including buses and taxis, alongside event tickets.
- Use forest green, glowing green accents and dark hues. Match typography and styling from **https://movies.vitusystems.com**: Inter typography, green-black surfaces and restrained green glow.
- The supplied system map is the long-term scope: buyer app, organizer portal, door staff, payments, notifications and operations.
- The user explicitly selected **MarzPay Uganda**, https://wallet.wearemarz.com, for payments. Do not substitute Stripe or Whop.

## Current scope and boundaries

This is an explicitly labelled **demo**, not a production ticket seller.

- Clerk provides verified sign-in. PostgreSQL account records default to buyer; explicit organizer enrollment grants management of only that account's events. Door-staff access comes only from organizer-created event/gate assignments to existing verified Clerk emails.
- Authenticated events are globally visible and share inventory across buyers. Orders and tickets belong to Clerk identities and persist across devices. Anonymous legacy demo events/orders are left intact but are not claimed by new users or included in shared inventory.
- Ticket holds last ten minutes. Seat and capacity checks, event edits, completion, and check-in use the same event-wide transaction lock. Check-in requires an event and gate, checks current permission, and rejects duplicate scans.
- Seeded example events have no organizer owner. For the book-to-door demo only, an organizer-enrolled buyer with confirmed tickets may use their `Demo self-check` station. It accepts only that account's own example-event tickets, never other buyers' tickets, and grants no event editing, guest-list, or gate-assignment access.
- Demo booking completion never takes money. Ticket recipient updates do not send email; refund requests do not move funds.
- Travel listings use fictional operators, fares and scheduled departures. Taxi bookings are per-seat shared scheduled taxis, not private vehicle hire or on-demand dispatch. No booking reserves a real carrier or tour.
- MarzPay integration is **sandbox-only**. It performs a read-only account-mode check before a collection and fails closed unless the provider explicitly reports sandbox mode. API credentials are server-only and requested through Secrets.
- Live money movement, signed payment callbacks, reconciliation, real refunds, wallet passes, notification delivery, offline synchronization and settlements require further work before launch.
- Do not remove MarzPay sandbox checks or enable live charges before verified payment processing is completed.

## Run and operate

- Managed frontend workflow: `artifacts/viticket: web`
- Managed backend workflow: `artifacts/api-server: API Server`
- `pnpm run typecheck` — full workspace typecheck.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate the API client and validation schemas.
- `pnpm --filter @workspace/db run push` — apply development schema changes.
- Managed workflows supply `PORT` and `BASE_PATH`. Do not start duplicate dev servers or hardcode service ports.
- Required secrets: `DATABASE_URL` and automatically provisioned Clerk configuration. Optional MarzPay sandbox secrets: `MARZPAY_API_KEY`, `MARZPAY_API_SECRET`. `SESSION_SECRET` is no longer used for browser workspace ownership.
- `pnpm --filter @workspace/api-server run test:accounts` — real-database concurrency and authorization regression checks with isolated, cleaned-up fixtures.

## Source of truth

- `lib/api-spec/openapi.yaml` — API contracts. Regenerate clients after any change.
- `lib/db/src/schema/` — Drizzle schema.
- `artifacts/api-server/src/lib/ticketing.ts` — shared reservations, inventory, account-owned demo tickets and seed events.
- `artifacts/api-server/src/lib/marzpay.ts` — server-only sandbox payment adapter.
- `artifacts/api-server/src/routes/ticketing.ts` — request validation and API responses.
- `artifacts/viticket/src/` — responsive React frontend.

## MarzPay documentation

- API/authentication: https://wallet.wearemarz.com/documentation/api
- Collections: https://wallet.wearemarz.com/documentation/collections
- Webhooks: https://wallet.wearemarz.com/documentation/webhooks
- Authentication is Basic Auth with base64 of `API_KEY:API_SECRET`.
- Collection references must be unique UUID v4 values.
- Production completion must verify reference, amount, currency and final status. Never issue real tickets from a browser redirect or a pending collection.
