import assert from "node:assert/strict";
import { createPublicKey, randomUUID, verify } from "node:crypto";
import { pool } from "@workspace/db";
import { reserve, complete, saveEvent, getEvents, getOrders, getOrganizerOrders, checkIn, getOfflineManifest, mutateOrder, orderView, serviceFeePercentToBasisPoints, createTicketCode } from "./ticketing";
import { decryptKyc, encryptKyc } from "./kyc";
import { deleteAccountAndData } from "./account-deletion";
import { createAccountDeletionRequest } from "./account-deletion-requests";
import { getOrganizerProfile, saveOrganizerProfile } from "./organizer-profiles";

// Real PostgreSQL concurrency/authorization regression. All fixtures are removed.
const prefix = `test_${randomUUID()}`;
const organizer = `${prefix}_organizer`;
const otherOrganizer = `${prefix}_other`;
const buyers = Array.from({ length: 12 }, (_, i) => `${prefix}_${i}`);
const staff = `${prefix}_staff`;
const users = [organizer, otherOrganizer, staff, ...buyers];
const ids: string[] = [];
const legacyEventId = `legacy_${randomUUID()}`;
const future = new Date(Date.now() + 7 * 86400000).toISOString();
const input: Parameters<typeof saveEvent>[1] = { title: "Authorization test", description: "Isolated regression fixture", category: "Music", city: "Kampala", venue: "Test venue", startsAt: future, price: 1000, vipPrice: 2000, capacity: 2, seated: false };
const rejected = async (fn: () => Promise<unknown>, status: number) => assert.rejects(fn, (e: unknown) => (e as { status: number }).status === status);
// Database authorization tests use synthetic account IDs. Production requests keep
// the default Clerk-backed verifier; this resolver isolates those storage tests.
const testIdentity = async (_owner: string) => ({ email: "buyer@example.com", name: "Verified test buyer" });
const namedTestIdentity = (email: string, name: string) => async (_owner: string) => ({ email, name });
try {
  const ticketCodes = Array.from({ length: 100 }, () => createTicketCode());
  assert.equal(new Set(ticketCodes).size, ticketCodes.length, "New ticket codes must be unique.");
  for (const code of ticketCodes) {
    assert.match(code, /^VT[A-Za-z0-9!_~-]{8}$/, "Ticket numbers use the ViTicket prefix followed by exactly eight mixed characters.");
    assert.match(code, /[A-Z]/, "Ticket numbers include uppercase letters.");
    assert.match(code, /[a-z]/, "Ticket numbers include lowercase letters.");
    assert.match(code, /\d/, "Ticket numbers include digits.");
    assert.match(code, /[-_~!]/, "Ticket numbers include symbols.");
  }
  const originalSessionSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = `test-session-secret-${prefix}`;
  const privateFields = { nin: "CF000000000000", phonePrimary: "+256700000001" };
  assert.deepEqual(decryptKyc<typeof privateFields>(encryptKyc(privateFields)), privateFields, "Organizer identity fields must round-trip through authenticated encryption.");
  if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSessionSecret;
  for (const id of users) await pool.query("INSERT INTO viticket_accounts(id,role) VALUES($1,$2)", [id, [organizer, otherOrganizer].includes(id) ? "organizer" : "buyer"]);
  const savedProfile = await saveOrganizerProfile(organizer, {
    displayName: "Test Organizer",
    description: "Own account profile",
    website: "https://events.example",
  });
  assert.equal(savedProfile.displayName, "Test Organizer");
  assert.equal((await getOrganizerProfile(organizer))?.website, "https://events.example");
  assert.equal(await getOrganizerProfile(otherOrganizer), null, "An organizer profile lookup is scoped to its owner.");
  await rejected(() => saveEvent(buyers[0], input), 403);
  const event = await saveEvent(organizer, input); ids.push(event.id);
  assert.equal((await getEvents(null)).find((listedEvent) => listedEvent.id === event.id)?.organizer, "Test Organizer",
    "Public event details use the organizer's profile name.");
  await saveOrganizerProfile(organizer, { displayName: "Updated Organizer", description: "Updated description", website: null });
  assert.equal((await getEvents(null)).find((listedEvent) => listedEvent.id === event.id)?.organizer, "Updated Organizer",
    "Changing the organizer profile name updates existing events without editing them.");
  await saveOrganizerProfile(organizer, savedProfile);
  assert.equal(event.serviceFeePercent, 6, "Organizers default to the six-percent ViTicket service fee.");
  await rejected(() => saveEvent(otherOrganizer, input, event.id), 404);
  const customFeeEvent = await saveEvent(otherOrganizer, { ...input, capacity: 10 }); ids.push(customFeeEvent.id);
  await pool.query("UPDATE viticket_accounts SET service_fee_basis_points=250 WHERE id=$1", [otherOrganizer]);
  const reducedFeeHold = await reserve(buyers[0], { eventId: customFeeEvent.id, tier: "Regular", quantity: 1 });
  assert.equal(reducedFeeHold.serviceFeePercent, 2.5);
  assert.equal(reducedFeeHold.fee, 25, "The reduced organizer rate is deducted from the ticket sale.");
  await pool.query("UPDATE viticket_accounts SET service_fee_basis_points=0 WHERE id=$1", [otherOrganizer]);
  const waivedFeeHold = await reserve(buyers[1], { eventId: customFeeEvent.id, tier: "Regular", quantity: 1 });
  assert.equal(waivedFeeHold.serviceFeePercent, 0);
  assert.equal(waivedFeeHold.fee, 0, "A zero-percent service fee is fully waived.");
  const customOrganizerOrders = await getOrganizerOrders(otherOrganizer);
  assert.deepEqual(customOrganizerOrders.map((order) => [order.serviceFeePercent, order.fee]).sort((a, b) => Number(a[0]) - Number(b[0])), [[0, 0], [2.5, 25]], "Changing the current organizer rate must not change an existing hold's fee snapshot.");
  assert.equal(serviceFeePercentToBasisPoints(6), 600);
  assert.equal(serviceFeePercentToBasisPoints(2.5), 250);
  assert.equal(serviceFeePercentToBasisPoints(0), 0);
  for (const invalidRate of [-0.01, 6.01, 1.001]) {
    assert.throws(() => serviceFeePercentToBasisPoints(invalidRate), (error: unknown) => (error as { status?: number }).status === 400, `Rate ${invalidRate} must be rejected.`);
  }
  const tiered = await saveEvent(organizer, {
    ...input,
    price: 5000,
    vipPrice: 5000,
    capacity: 20,
    ticketTypes: [{ name: "VVIP", price: 5000 }, { name: "Table", price: 25000 }],
  });
  ids.push(tiered.id);
  assert.deepEqual(tiered.ticketTypes, [{ name: "VVIP", price: 5000 }, { name: "Table", price: 25000 }]);
  await rejected(() => reserve(buyers[0], { eventId: tiered.id, tier: "Regular", quantity: 1 }), 400);
  const vvipOrder = await reserve(buyers[0], { eventId: tiered.id, tier: "VVIP", quantity: 2 });
  assert.equal(vvipOrder.subtotal, 10_000, "VVIP orders use the event's configured tier price.");
  const tableOrder = await reserve(buyers[1], { eventId: tiered.id, tier: "Table", quantity: 1 });
  assert.equal(tableOrder.subtotal, 25_000, "Table orders use the event's configured table price.");
  const customTypesEvent = await saveEvent(organizer, {
    ...input,
    capacity: 20,
    ticketTypes: [{ name: "Early Bird", price: 2500 }, { name: "Backstage", price: 12_000 }],
  });
  ids.push(customTypesEvent.id);
  assert.deepEqual(customTypesEvent.ticketTypes, [
    { name: "Early Bird", price: 2500 },
    { name: "Backstage", price: 12_000 },
  ], "Organizers can add ticket types beyond the built-in options.");
  await rejected(() => saveEvent(organizer, {
    ...input,
    capacity: 20,
    ticketTypes: [{ name: "Student", price: 1000 }, { name: "student", price: 1500 }],
  }), 400);
  await rejected(() => saveEvent(organizer, {
    ...input,
    seated: true,
    ticketTypes: [{ name: "Table", price: 25_000 }],
  }), 400);
  const travelEventId = `travel_${randomUUID()}`;
  ids.push(travelEventId);
  await pool.query("INSERT INTO viticket_events(id,owner,data) VALUES($1,$2,$3)", [
    travelEventId,
    organizer,
    JSON.stringify({
      ...input, id: travelEventId, image: "", featured: false, organizer: "Test operator",
      travel: {
        kind: "Bus", origin: "Kampala", destination: "Jinja", pickup: "Test stop", dropoff: "Test stop",
        durationMinutes: 120, operator: "Test operator", amenities: [], itinerary: [],
      },
    }),
  ]);
  await rejected(() => reserve(buyers[0], { eventId: travelEventId, tier: "Regular", quantity: 1 }), 503);
  const races = await Promise.allSettled(buyers.map(owner => reserve(owner, { eventId: event.id, tier: "Regular", quantity: 1 })));
  assert.equal(races.filter(r => r.status === "fulfilled").length, 2, "Global capacity must admit only two concurrent holds.");
  const wins = races.flatMap((r, i) => r.status === "fulfilled" ? [{ owner: buyers[i], order: r.value }] : []);
  assert.equal(wins[0].order.fee, 60, "Viticket must retain six percent of the ticket sale.");
  assert.equal(wins[0].order.total, 1000, "The system fee must not be added to the buyer's listed ticket price.");
  assert.equal(wins[0].order.total - wins[0].order.fee, 940, "The organizer must receive the remaining 94 percent.");
  const oldUnpaidHold = orderView({
    id: "legacy-fee-hold",
    data: { ...wins[0].order, total: 1060 },
    status: "held",
    expires_at: new Date(Date.now() + 60_000),
  });
  assert.equal(oldUnpaidHold.total, 1000, "Unpaid holds from the previous fee model must show the listed price.");
  assert.equal((await getEvents(otherOrganizer)).find(e => e.id === event.id)?.remaining, 0);
  await rejected(() => complete(buyers[11], wins[0].order.id, { name: "No", email: "buyer@example.com", phone: "" }, testIdentity), 404);
  const confirmed = await complete(wins[0].owner, wins[0].order.id, { name: "Buyer", email: "buyer@example.com", phone: "" }, testIdentity);
  assert.equal((await getOrders(wins[0].owner)).some(order => order.id === confirmed.id), false, "Unpaid legacy confirmations must not appear as tickets.");
  await pool.query("UPDATE viticket_orders SET data=data || $1::jsonb WHERE id=$2", [JSON.stringify({ marzpay: { state: "paid", transactionId: `test-${confirmed.id}` } }), confirmed.id]);
  assert.equal((await getOrders(wins[0].owner))[0].tickets[0].id, confirmed.tickets[0].id, "Same account recovers its ticket without a browser cookie.");
  assert.equal(confirmed.tickets[0].identityVerified, true, "Issued tickets are linked to an account with a verified email.");
  assert.equal((await getOrganizerOrders(organizer)).length, 4, "Organizer orders include the two new tiered test holds.");
  assert.equal((await getOrganizerOrders(otherOrganizer)).length, 2, "The other organizer sees only its own fee-test reservations.");
  await rejected(() => getOrganizerOrders(buyers[0]), 403);
  const customTierOrder = await reserve(buyers[2], { eventId: customTypesEvent.id, tier: "Early Bird", quantity: 2 });
  assert.equal(customTierOrder.subtotal, 5000, "Custom ticket labels are accepted for booking and use their configured price.");
  await rejected(() => reserve(buyers[3], { eventId: customTypesEvent.id, tier: "General Admission", quantity: 1 }), 400);
  await pool.query("UPDATE viticket_events SET data=data || '{\"archived\":true}'::jsonb WHERE id=$1", [customTypesEvent.id]);
  assert.equal((await getEvents(organizer)).find(event => event.id === customTypesEvent.id)?.archived, true);
  assert.equal((await getOrders(buyers[2])).some(order => order.id === customTierOrder.id), true, "Removing an event from the public site must retain existing order records.");
  await rejected(() => reserve(buyers[4], { eventId: customTypesEvent.id, tier: "Early Bird", quantity: 1 }), 404);
  const scan = { eventId: event.id, gate: "North", code: confirmed.tickets[0].code };
  await rejected(() => checkIn(otherOrganizer, scan), 403);
  await rejected(() => checkIn(staff, scan), 403);
  const assignment = randomUUID();
  await pool.query("INSERT INTO viticket_gate_assignments(id,event_id,user_id,email,gate) VALUES($1,$2,$3,$4,$5)", [assignment, event.id, staff, "staff@example.com", "North"]);
  const manifest = await getOfflineManifest(staff, event.id, "North");
  const manifestPublicKey = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(manifest.publicKey, "base64url")]), format: "der", type: "spki" });
  const manifestPayload = { eventId: manifest.eventId, eventTitle: manifest.eventTitle, gate: manifest.gate, issuedAt: manifest.issuedAt, expiresAt: manifest.expiresAt, tickets: manifest.tickets };
  assert.equal(verify(null, Buffer.from(JSON.stringify(manifestPayload)), manifestPublicKey, Buffer.from(manifest.signature, "base64url")), true, "Offline manifests must carry a valid server signature.");
  await rejected(() => checkIn(staff, { ...scan, gate: "South" }), 403);
  const scans = await Promise.allSettled([checkIn(staff, scan), checkIn(organizer, scan)]);
  assert.equal(scans.filter(r => r.status === "fulfilled").length, 1, "Concurrent scans admit once.");
  await pool.query("DELETE FROM viticket_gate_assignments WHERE id=$1", [assignment]);
  await rejected(() => checkIn(staff, scan), 403);
  await pool.query("UPDATE viticket_orders SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1", [wins[1].order.id]);
  await rejected(() => complete(wins[1].owner, wins[1].order.id, { name: "Late", email: "late@example.com", phone: "" }, namedTestIdentity("late@example.com", "Late")), 409);
  await reserve(buyers[11], { eventId: event.id, tier: "VIP", quantity: 1 });
  await rejected(() => saveEvent(organizer, { ...input, capacity: 1 }, event.id), 409);
  const seated = await saveEvent(organizer, { ...input, capacity: 10, seated: true }); ids.push(seated.id);
  const seats = await Promise.allSettled(buyers.map(owner => reserve(owner, { eventId: seated.id, tier: "Regular", quantity: 1, seats: ["A10"] })));
  assert.equal(seats.filter(r => r.status === "fulfilled").length, 1, "The same seat cannot be held by two buyers.");
  await rejected(() => saveEvent(organizer, { ...input, capacity: 5, seated: true }, seated.id), 409);
  const held = seats.find(r => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>>;
  const seatOwner = buyers[seats.indexOf(held)];
  await rejected(() => mutateOrder(otherOrganizer, held.value.id, () => {}), 404);
  const legacyData = { ...input, id: legacyEventId, image: "", featured: false, organizer: "Old listing" };
  await pool.query("INSERT INTO viticket_events(id,owner,data) VALUES($1,NULL,$2)", [legacyEventId, JSON.stringify(legacyData)]);
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const productionEvents = await getEvents(organizer);
  assert.equal(productionEvents.some(e => e.id === legacyEventId), false, "Legacy ownerless inventory must not appear in production listings.");
  assert.equal(productionEvents.some(e => e.id === event.id), true, "Production listings must retain real organizer-owned events.");
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  assert.equal((await getEvents(organizer)).some(e => e.id === legacyEventId), false, "Legacy ownerless inventory stays hidden in every environment.");
  await rejected(() => reserve(organizer, { eventId: legacyEventId, tier: "Regular", quantity: 1 }), 404);
  await rejected(() => checkIn(organizer, { eventId: legacyEventId, gate: "Main gate", code: "old-code" }), 404);
  await rejected(() => saveEvent(organizer, input, legacyEventId), 404);
  const deletionSubmissions = await Promise.all([
    createAccountDeletionRequest(organizer),
    createAccountDeletionRequest(organizer),
  ]);
  assert.equal(deletionSubmissions.filter((entry) => entry.created).length, 1, "Concurrent Danger Zone submissions create only one pending request.");
  const firstDeletionRequest = deletionSubmissions[0]!;
  const repeatedDeletionRequest = deletionSubmissions[1]!;
  assert.equal(firstDeletionRequest.request.status, "pending");
  assert.equal(repeatedDeletionRequest.request.id, firstDeletionRequest.request.id);
  await rejected(
    () => deleteAccountAndData(organizer, async () => {}, { requestId: randomUUID(), completedBy: staff }),
    409,
  );
  assert.equal((await pool.query("SELECT id FROM viticket_accounts WHERE id=$1", [organizer])).rowCount, 1, "A deletion without the matching pending request must not remove the account.");
  let deletedIdentity = "";
  await deleteAccountAndData(
    organizer,
    async (id) => { deletedIdentity = id; },
    { requestId: firstDeletionRequest.request.id, completedBy: staff },
  );
  assert.equal(deletedIdentity, organizer, "Account deletion must remove the matching sign-in identity.");
  assert.equal((await pool.query("SELECT id FROM viticket_accounts WHERE id=$1", [organizer])).rowCount, 0);
  assert.equal(await getOrganizerProfile(organizer), null, "Account deletion removes the organizer profile.");
  const deletionAudit = await pool.query<{ status: string; completed_by: string; completed_at: Date | null }>(
    "SELECT status,completed_by,completed_at FROM viticket_account_deletion_requests WHERE id=$1",
    [firstDeletionRequest.request.id],
  );
  assert.deepEqual(
    [deletionAudit.rows[0]?.status, deletionAudit.rows[0]?.completed_by, Boolean(deletionAudit.rows[0]?.completed_at)],
    ["completed", staff, true],
    "The request retains its completion status and admin audit after the account is deleted.",
  );
  assert.equal((await pool.query("SELECT id FROM viticket_events WHERE owner=$1", [organizer])).rowCount, 0);
  assert.equal((await pool.query("SELECT id FROM viticket_orders WHERE owner=$1 OR event_id=ANY($2::text[])", [organizer, ids.filter((id) => id !== customFeeEvent.id)])).rowCount, 0);
  assert.equal((await pool.query("SELECT id FROM viticket_orders WHERE event_id=$1", [customFeeEvent.id])).rowCount, 2, "Deleting one organizer must not remove another organizer's ticket orders.");
  assert.equal((await pool.query("SELECT id FROM viticket_accounts WHERE id=$1", [buyers[0]])).rowCount, 1, "Deleting an organizer must not remove other users' accounts.");
  const rollbackOwner = `${prefix}_rollback`;
  const rollbackEvent = `rollback_${randomUUID()}`;
  users.push(rollbackOwner);
  ids.push(rollbackEvent);
  await pool.query("INSERT INTO viticket_accounts(id,role) VALUES($1,'buyer')", [rollbackOwner]);
  await pool.query("INSERT INTO viticket_events(id,owner,data) VALUES($1,$2,$3)", [
    rollbackEvent, rollbackOwner, JSON.stringify({ ...input, id: rollbackEvent, image: "" }),
  ]);
  const rollbackRequest = await createAccountDeletionRequest(rollbackOwner);
  await rejected(() => deleteAccountAndData(
    rollbackOwner,
    async () => { throw new Error("identity provider unavailable"); },
    { requestId: rollbackRequest.request.id, completedBy: staff },
  ), 503);
  assert.equal((await pool.query("SELECT id FROM viticket_accounts WHERE id=$1", [rollbackOwner])).rowCount, 1, "A sign-in deletion failure must roll back app data removal.");
  assert.equal((await pool.query("SELECT id FROM viticket_events WHERE id=$1", [rollbackEvent])).rowCount, 1);
  const pendingRollbackRequest = await pool.query<{ status: string }>(
    "SELECT status FROM viticket_account_deletion_requests WHERE id=$1",
    [rollbackRequest.request.id],
  );
  assert.equal(pendingRollbackRequest.rows[0]?.status, "pending", "A failed identity deletion must leave the request pending for retry.");
  process.stdout.write("PASS: account/event isolation, transactional account deletion, travel checkout lockout, legacy inventory exclusion, payment-verified tickets, signed offline lists, duplicate scan protection, capacity/seat locks and expiry.\n");
} finally {
  await pool.query("DELETE FROM viticket_gate_assignments WHERE event_id=ANY($1::text[])", [ids]);
  await pool.query("DELETE FROM viticket_account_deletion_requests WHERE user_id=ANY($1::text[]) OR completed_by=ANY($1::text[])", [users]);
  await pool.query("DELETE FROM viticket_orders WHERE owner=ANY($1::text[])", [users]);
  await pool.query("DELETE FROM viticket_events WHERE id=$1", [legacyEventId]);
  await pool.query("DELETE FROM viticket_events WHERE owner=ANY($1::text[])", [users]);
  await pool.query("DELETE FROM viticket_accounts WHERE id=ANY($1::text[])", [users]);
  await pool.end();
}
