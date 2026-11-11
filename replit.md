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

- Demo data persists in PostgreSQL and is scoped to an anonymous browser workspace using a signed, HTTP-only cookie. This is not a user account or a role/security model for production.
- Seeded example events are globally visible. User-created events and all booking inventory, tickets and organizer activity are isolated per demo workspace.
- Ticket holds last ten minutes. Seat and capacity checks run inside transactions protected with advisory locks. Check-in updates are locked and reject duplicate scans.
- Demo booking completion never takes money. Ticket recipient updates do not send email; refund requests do not move funds.
- Travel listings use fictional operators, fares and scheduled departures. Taxi bookings are per-seat shared scheduled taxis, not private vehicle hire or on-demand dispatch. No booking reserves a real carrier or tour.
- MarzPay integration is **sandbox-only**. It performs a read-only account-mode check before a collection and fails closed unless the provider explicitly reports sandbox mode. API credentials are server-only and requested through Secrets.
- Live money movement, shared production inventory, authenticated role separation, signed payment callbacks, reconciliation, real refunds, wallet passes, notification delivery, offline synchronization, team permissions and settlements require further work before launch.
- Do not remove MarzPay sandbox checks or enable live charges on this browser-isolated demo.

## Run and operate

- Managed frontend workflow: `artifacts/viticket: web`
- Managed backend workflow: `artifacts/api-server: API Server`
- `pnpm run typecheck` — full workspace typecheck.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate the API client and validation schemas.
- `pnpm --filter @workspace/db run push` — apply development schema changes.
- Managed workflows supply `PORT` and `BASE_PATH`. Do not start duplicate dev servers or hardcode service ports.
- Required secrets: `DATABASE_URL`, `SESSION_SECRET`. Optional MarzPay sandbox secrets: `MARZPAY_API_KEY`, `MARZPAY_API_SECRET`.

## Source of truth

- `lib/api-spec/openapi.yaml` — API contracts. Regenerate clients after any change.
- `lib/db/src/schema/` — Drizzle schema.
- `artifacts/api-server/src/lib/ticketing.ts` — reservations, inventory, demo tickets and seed events.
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
