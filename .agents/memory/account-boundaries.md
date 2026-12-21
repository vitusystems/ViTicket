---
name: Account and inventory boundaries
description: Security decisions for organizer enrollment, legacy inventory isolation, and shared reservation locking.
---

Organizer enrollment is self-service, not a platform administrator grant. Buyers can become organizers, but ownership alone determines which events and gate assignments they may manage.

**Why:** Independent event organizers need onboarding without a global administrator; elevating the role must never expose other organizers' data.

**How to apply:** Enforce both organizer role and event ownership server-side. Door access requires a current event/gate assignment to an existing verified Clerk account.

Organizers may view and edit only their own user and organizer profiles, never buyer accounts or another organizer's account.

**Why:** The user limited organizer account editing to the organizer's own accounts.

**How to apply:** Enforce ownership server-side on every organizer profile read or update.

Never claim anonymous browser demo data on sign-up or sign-in.

**Why:** A browser cookie is not evidence that a verified identity owns historical tickets or events. Guessing a migration would leak data.

**How to apply:** Retain historical rows, but exclude ownerless events and their orders from listings, booking, ticket access, check-in, and inventory. Do not delete them as part of cleanup.

Do not seed public example events or allow self-check access to ownerless events.

**Why:** Ownerless records have no verified organizer or buyer relationship. Keeping them out of live flows avoids exposing fictional inventory while preserving historical rows.

**How to apply:** Require an owned event or an explicit event/gate assignment for every ticket, check-in, and offline-manifest operation.

Use one event-wide transaction lock for every inventory-affecting operation, including order completion and event edits.

**Why:** Owner-scoped locks cannot prevent two buyers taking the same seat; a completion racing an expired hold must not oversell.

**How to apply:** Keep reservation, completion, event-capacity changes, and check-in lock ordering consistent. Payment work must preserve this invariant and require verified payment before issuing tickets.
