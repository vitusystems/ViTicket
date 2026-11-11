---
name: Account and inventory boundaries
description: Security decisions for organizer enrollment, legacy demo isolation, and shared reservation locking.
---

Organizer enrollment is self-service, not a platform administrator grant. Buyers can become organizers, but ownership alone determines which events and gate assignments they may manage.

**Why:** Independent event organizers need onboarding without a global administrator; elevating the role must never expose other organizers' data.

**How to apply:** Enforce both organizer role and event ownership server-side. Door access requires a current event/gate assignment to an existing verified Clerk account.

Never claim anonymous browser demo data on sign-up or sign-in.

**Why:** A browser cookie is not evidence that a verified identity owns historical tickets or events. Guessing a migration would leak data.

**How to apply:** Retain legacy rows but exclude anonymous orders from shared inventory and anonymous-created events from the authenticated catalogue. Seeded public examples remain available.

Seeded examples retain a narrowly scoped self-check demonstration: organizer-enrolled buyers may scan only their own example-event tickets, never anyone else's.

**Why:** Ownerless seeded examples otherwise have no authorized scanner, breaking their book-to-door demonstration. Granting global organizer access would violate account isolation.

**How to apply:** Require the fixed demo station and an allowlisted ownerless seed event, and restrict ticket lookup to the authenticated buyer. This exception must not grant editing, guest-list, or gate-assignment permissions.

Use one event-wide transaction lock for every inventory-affecting operation, including order completion and event edits.

**Why:** Owner-scoped locks cannot prevent two buyers taking the same seat; a completion racing an expired hold must not oversell.

**How to apply:** Keep reservation, completion, event-capacity changes, and check-in lock ordering consistent. Payment work must preserve this invariant and sandbox protections.
