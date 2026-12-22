import { createHmac, createPrivateKey, createPublicKey, randomInt, randomUUID, sign } from "node:crypto";
import { pool } from "@workspace/db";
import { clerkClient } from "@clerk/express";
import { sendPush } from "./push";
import { logger } from "./logger";
import { eventFlyerFile } from "./objectStorage";
import { fail } from "./errors";
import { createPaidTicketSettlements } from "./ticket-settlements";
import type { EventInput, ListOrdersResponse, ListAttendeesResponse, GetOfflineManifestResponse } from "@workspace/api-zod";
import type { TravelDetails } from "@workspace/api-zod";
type Order = ReturnType<typeof ListOrdersResponse.parse>[number];
type Ticket = ReturnType<typeof ListAttendeesResponse.parse>[number] & {
  attendeeUserId?: string | null;
  checkedInBy?: string;
  checkedInGate?: string;
  offlineScanId?: string;
};
type StoredTicket = Ticket & { checkedInBy?: string; checkedInGate?: string; offlineScanId?: string };
export type TicketTierName = string;
export type EventTicketType = { name: TicketTierName; price: number };
type StoredEventInput = Omit<EventInput, "startsAt" | "ticketTypes"> & { startsAt: string; ticketTypes?: EventTicketType[] };

export const categories = ["Music", "Arts & Theatre", "Nightlife", "Sports", "Experiences", "Business"];
const TICKET_CODE_GROUPS = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz", "0123456789", "-_~!"] as const;
const TICKET_CODE_ALPHABET = TICKET_CODE_GROUPS.join("");
export function createTicketCode() {
  // Include every character class, then fill and shuffle with cryptographic randomness.
  const characters = TICKET_CODE_GROUPS.map(group => group[randomInt(group.length)]);
  while (characters.length < 8) characters.push(TICKET_CODE_ALPHABET[randomInt(TICKET_CODE_ALPHABET.length)]);
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
  }
  return `VT${characters.join("")}`;
}
export { TicketingError, fail } from "./errors";
export const DEFAULT_SERVICE_FEE_PERCENT = 6;
export function serviceFeePercentToBasisPoints(percent: number) {
  const scaled = percent * 100;
  if (!Number.isFinite(percent) || percent < 0 || percent > DEFAULT_SERVICE_FEE_PERCENT || Math.abs(scaled - Math.round(scaled)) > 1e-8) {
    fail(400, "Set the service fee from 0% to 6% in increments of 0.01%.");
  }
  return Math.round(scaled);
}
export function calculateServiceFee(subtotal: number, discount: number, serviceFeePercent: number) {
  const buyerTotal = Math.max(0, subtotal - Math.min(subtotal, Math.max(0, discount)));
  return Math.round(buyerTotal * serviceFeePercent / 100);
}
export type EventData = Omit<StoredEventInput, "ticketTypes"> & { ticketTypes: EventTicketType[]; id: string; image: string; featured: boolean; organizer: string; serviceFeePercent: number; visibility?: "published" | "hidden"; archived: boolean; travel?: TravelDetails };
type StoredEventData = Omit<EventData, "ticketTypes" | "serviceFeePercent"> & { ticketTypes?: EventTicketType[]; serviceFeePercent?: number };
type EventRow = {
  id: string;
  owner: string | null;
  data: StoredEventData;
  service_fee_basis_points?: number;
  organizer_display_name?: string | null;
};
type OrderRow = { id: string; data: Order; status: Order["status"]; expires_at: Date; owner?: string };
export type TicketPaymentSettlement = { paymentId?: string; reference: string; transactionId: string; method?: "nylonpay" | "marzpay" | "free" };
type EffectClient = { query: (query: string, values?: unknown[]) => Promise<{ rowCount: number | null; rows: Record<string, unknown>[] }> };
type TransactionalOrderEffect = (client: EffectClient, order: Order) => Promise<void>;

export function orderView(row: OrderRow): Order {
  const status = row.status === "held" && new Date(row.expires_at).getTime() <= Date.now() ? "expired" : row.status;
  const data = { ...row.data };
  const paymentData = data as Order & { nylonpay?: { state?: string }; marzpay?: { state?: string } };
  const paymentState = paymentData.nylonpay?.state ?? paymentData.marzpay?.state ?? "";
  const requestedPercent = Number((data as Order & { serviceFeePercent?: number }).serviceFeePercent);
  const serviceFeePercent = Number.isFinite(requestedPercent) &&
    requestedPercent >= 0 && requestedPercent <= DEFAULT_SERVICE_FEE_PERCENT &&
    Math.abs(requestedPercent * 100 - Math.round(requestedPercent * 100)) <= 1e-8
    ? requestedPercent
    : DEFAULT_SERVICE_FEE_PERCENT;
  data.serviceFeePercent = serviceFeePercent;
  if (row.status === "held" && !["initiating", "processing", "paid"].includes(paymentState)) {
    const subtotal = Math.max(0, Number(data.subtotal) || 0);
    const discount = Math.min(subtotal, Math.max(0, Number(data.discount) || 0));
    const buyerTotal = subtotal - discount;
    data.fee = calculateServiceFee(subtotal, discount, serviceFeePercent);
    data.total = buyerTotal;
  }
  return { ...data, status };
}
export function publicEventImage(id: string, image: string) {
  return image.startsWith("/objects/event-flyers/")
    ? `/api/share/events/${encodeURIComponent(id)}/image`
    : image;
}
function legacyTicketTypes(event: Pick<EventInput, "price" | "vipPrice">): EventTicketType[] {
  return [
    { name: "Regular", price: Number(event.price) },
    { name: "VIP", price: Number(event.vipPrice) },
  ];
}
function normalizeEventData(data: StoredEventData, serviceFeePercent: number): EventData {
  const ticketTypes = data.ticketTypes?.length ? data.ticketTypes : legacyTicketTypes(data);
  const lowestPrice = Math.min(...ticketTypes.map((ticket) => ticket.price));
  return {
    ...data,
    ticketTypes,
    serviceFeePercent,
    archived: data.archived === true,
    price: lowestPrice,
    vipPrice: ticketTypes.find((ticket) => ticket.name === "VIP")?.price ?? lowestPrice,
  };
}
export async function getOrders(owner: string) {
  const result = await pool.query<OrderRow>("SELECT o.id,o.data,o.status,o.expires_at FROM viticket_orders o JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL WHERE o.owner=$1 AND (o.status='held' OR (COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid')) ORDER BY o.created_at DESC", [owner]);
  const orders: Order[] = result.rows.map(orderView);
  if (!orders.length) return orders;
  const settlements = await pool.query<{
    ticket_id: string; status: string; refund_deadline: Date; has_refund_phone: boolean;
  }>(
    `SELECT s.ticket_id,s.status,s.refund_deadline,
       EXISTS (SELECT 1 FROM viticket_ticket_payments p
               WHERE p.order_id=s.order_id AND p.refund_phone_ciphertext IS NOT NULL) AS has_refund_phone
     FROM viticket_ticket_settlements s
     WHERE s.buyer_id=$1 AND s.order_id=ANY($2::text[])`,
    [owner, orders.map(order => order.id)],
  );
  const byTicket = new Map(settlements.rows.map(row => [row.ticket_id, row]));
  return orders.map(order => ({
    ...order,
    tickets: order.tickets.map(ticket => {
      const settlement = byTicket.get(ticket.id);
        return {
        ...ticket,
        settlementStatus: (settlement?.status ?? null) as Ticket["settlementStatus"],
        settlementDeadline: settlement?.refund_deadline?.toISOString() ?? null,
        hasRefundPhone: settlement?.has_refund_phone ?? false,
        } as Ticket;
      }),
  })) as Order[];
}
export async function getEvents(owner: string | null) {
  const events = await pool.query<EventRow>(
    `SELECT e.id,e.owner,e.data,a.service_fee_basis_points,p.display_name AS organizer_display_name
     FROM viticket_events e
     JOIN viticket_accounts a ON a.id=e.owner
     LEFT JOIN viticket_organizer_profiles p ON p.owner=e.owner
     WHERE e.owner IS NOT NULL
     ORDER BY e.data->>'startsAt'`,
  );
  const held = await pool.query<OrderRow>("SELECT o.* FROM viticket_orders o JOIN viticket_accounts a ON a.id=o.owner WHERE (o.status IN ('confirmed','refund_requested') AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid') OR (o.status='held' AND o.expires_at>NOW())");
  const orders = held.rows.map(orderView);
  return events.rows.map(row => {
    const event = normalizeEventData(row.data, Number(row.service_fee_basis_points ?? 600) / 100);
    const active = orders.filter(o => o.eventId === row.id && ["held", "confirmed", "refund_requested"].includes(o.status));
    return {
      ...event, id: row.id, isOwned: Boolean(owner && row.owner === owner),
      organizer: row.organizer_display_name?.trim() || (event.organizer === "Your events" ? "Event organizer" : event.organizer),
      image: publicEventImage(row.id, event.image),
      remaining: Math.max(0, event.capacity - active.reduce((sum, o) => sum + o.quantity, 0)),
      reservedSeats: active.flatMap(o => o.seats),
    };
  });
}

export async function saveEvent(owner: string, data: StoredEventInput, id?: string) {
  if (!categories.includes(data.category)) fail(400, "Travel departures are managed separately from event listings.");
  await requireOrganizer(owner);
  if (!Number.isFinite(Date.parse(data.startsAt)) || Date.parse(data.startsAt) <= Date.now()) fail(400, "Choose an event date in the future.");
  if (data.seated && data.capacity > 80) fail(400, "The seat map supports up to 80 seats. Set capacity to 80 or fewer.");
  const ticketTypes = data.ticketTypes?.length ? data.ticketTypes : legacyTicketTypes(data);
  const normalizedTicketTypes = ticketTypes.map((ticket) => ({ ...ticket, name: ticket.name.trim() }));
  if (
    ticketTypes.length > 12 ||
    normalizedTicketTypes.some((ticket) => !ticket.name || ticket.name.length > 40) ||
    new Set(normalizedTicketTypes.map((ticket) => ticket.name.toLowerCase())).size !== ticketTypes.length
  ) {
    fail(400, "Add up to 12 ticket types with unique names of 1 to 40 characters.");
  }
  if (!ticketTypes.length || normalizedTicketTypes.some((ticket) =>
    !Number.isInteger(ticket.price) || ticket.price < 0 || ticket.price > 10_000_000)) {
    fail(400, "Add at least one ticket type with a valid price in UGX.");
  }
  if (data.seated && normalizedTicketTypes.some((ticket) => ticket.name.toLowerCase() === "table")) {
    fail(400, "Table bookings are available for general-admission events, not row-and-seat events.");
  }
  const lowestPrice = Math.min(...normalizedTicketTypes.map((ticket) => ticket.price));
  const normalizedInput: StoredEventInput = {
    ...data,
    ticketTypes: normalizedTicketTypes,
    price: lowestPrice,
    vipPrice: ticketTypes.find((ticket) => ticket.name === "VIP")?.price ?? lowestPrice,
  };
  const eventId = id ?? randomUUID();
  let adminVisibility: EventData["visibility"] = "published";
  let adminFeatured = false;
  let existingImage: string | undefined;
  let savedImage = data.image;
  let archived = false;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [eventId]);
    if (id) {
      const old = await client.query<EventRow>("SELECT * FROM viticket_events WHERE id=$1 AND owner=$2 FOR UPDATE", [id, owner]);
      if (!old.rows[0]) fail(404, "This event isn't owned by your account.");
      existingImage = old.rows[0].data.image;
      adminVisibility = old.rows[0].data.visibility ?? "published";
      adminFeatured = old.rows[0].data.featured;
      archived = old.rows[0].data.archived === true;
       const active = await client.query("SELECT COALESCE(SUM((o.data->>'quantity')::integer),0)::integer AS quantity FROM viticket_orders o JOIN viticket_accounts a ON a.id=o.owner WHERE event_id=$1 AND ((status IN ('confirmed','refund_requested') AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid') OR (status='held' AND expires_at>NOW()))", [id]);
      const count = active.rows[0].quantity as number;
      if (count > data.capacity) fail(409, "Capacity cannot be smaller than reserved tickets.");
       const reserved = await client.query<OrderRow>("SELECT o.* FROM viticket_orders o JOIN viticket_accounts a ON a.id=o.owner WHERE event_id=$1 AND ((status IN ('confirmed','refund_requested') AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid') OR (status='held' AND expires_at>NOW()))", [id]);
      if (reserved.rows.flatMap(r => r.data.seats).some(seat => (seat.charCodeAt(0) - 65) * 10 + Number(seat.slice(1)) > data.capacity)) fail(409, "Capacity cannot exclude an already reserved seat.");
      if (count > 0 && data.seated !== old.rows[0].data.seated) fail(409, "Seating mode cannot change while reservations exist.");
      if (count > 0 && (data.startsAt !== old.rows[0].data.startsAt || data.venue !== old.rows[0].data.venue || data.title !== old.rows[0].data.title)) {
        fail(409, "Title, date and venue cannot change after reservations. Create a new event instead.");
      }
    }
    if (!savedImage && existingImage) savedImage = existingImage;
    if (id && savedImage === `/api/share/events/${encodeURIComponent(id)}/image`) {
      savedImage = existingImage;
    }
    if (!savedImage) savedImage = "/images/hero-festival.webp";
    if (savedImage.startsWith("/objects/event-flyers/") && savedImage !== existingImage) {
      const upload = await client.query<{ content_type: string; size: number }>(
        "SELECT content_type,size FROM viticket_event_flyer_uploads WHERE owner=$1 AND object_path=$2 AND created_at>NOW()-INTERVAL '24 hours' FOR UPDATE",
        [owner, savedImage],
      );
      if (!upload.rows[0]) fail(400, "Upload your event flyer from this account before saving it.");
      const file = await eventFlyerFile(savedImage);
      const [metadata] = await file.getMetadata();
      const contentType = String(metadata.contentType ?? "");
      const size = Number(metadata.size);
      if (!["image/jpeg", "image/png", "image/webp"].includes(contentType) || size <= 0 || size > 10 * 1024 * 1024 ||
        contentType !== upload.rows[0].content_type || size !== Number(upload.rows[0].size)) {
        fail(400, "The flyer must be a JPEG, PNG or WebP image up to 10 MB.");
      }
      await client.query("DELETE FROM viticket_event_flyer_uploads WHERE owner=$1 AND object_path=$2", [owner, savedImage]);
    } else if (!savedImage.startsWith("/objects/event-flyers/") && !savedImage.startsWith("/images/")) {
      fail(400, "Choose a preset image or upload an event flyer.");
    }
    const event: EventData = {
      ...normalizedInput, ticketTypes: normalizedTicketTypes, id: eventId, image: savedImage,
      featured: adminFeatured, visibility: adminVisibility, organizer: "Your events",
      serviceFeePercent: DEFAULT_SERVICE_FEE_PERCENT, archived,
    };
    await client.query("INSERT INTO viticket_events(id, owner, data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data", [eventId, owner, JSON.stringify(event)]);
    await client.query("COMMIT");
  } catch (err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
  return (await getEvents(owner)).find(e => e.id === eventId)!;
}

export async function reserve(owner: string, input: { eventId: string; tier: TicketTierName; quantity: number; seats?: string[] }) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 8) fail(400, "Choose between 1 and 8 tickets.");
  if (typeof input.tier !== "string" || !input.tier.trim() || input.tier.trim().length > 40) fail(400, "Invalid ticket type.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.eventId]);
    const { rows } = await client.query<EventRow>(
      "SELECT e.id,e.owner,e.data,a.service_fee_basis_points FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner WHERE e.id=$1 AND e.owner IS NOT NULL",
      [input.eventId],
    );
    const storedEvent = rows[0]?.data;
    if (!storedEvent) fail(404, "Event not found.");
    const event = normalizeEventData(storedEvent, Number(rows[0].service_fee_basis_points ?? 600) / 100);
    if (event.archived) fail(404, "Event not found.");
    if ((event as EventData & { visibility?: string }).visibility === "hidden") fail(404, "Event not found.");
    if (event.travel) fail(503, "Travel bookings are coming soon.");
    if (Date.parse(event.startsAt) <= Date.now()) fail(400, "This event is no longer accepting bookings.");
     const holds = await client.query<OrderRow>("SELECT o.* FROM viticket_orders o JOIN viticket_accounts a ON a.id=o.owner WHERE event_id=$1 AND ((status IN ('confirmed','refund_requested') AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid') OR (status='held' AND expires_at>NOW()))", [input.eventId]);
    const active = holds.rows.map(orderView);
    if (holds.rows.filter(o => o.owner === owner && orderView(o).status === "held").length >= 5) fail(429, "Finish an existing checkout or wait for holds to expire before reserving more.");
    if (active.reduce((s, o) => s + o.quantity, 0) + input.quantity > event.capacity) fail(409, "Not enough tickets remain. Try fewer tickets.");
    const seats = input.seats ?? [];
    if (event.seated) {
      if (seats.length !== input.quantity || new Set(seats).size !== seats.length) fail(400, "Select one unique seat per ticket.");
      const occupied = new Set(active.flatMap(o => o.seats));
      for (const seat of seats) {
        if (!/^[A-H](?:[1-9]|10)$/.test(seat)) fail(400, "Invalid seat.");
        const seatIndex = (seat.charCodeAt(0) - 65) * 10 + Number(seat.slice(1));
        if (seatIndex > event.capacity) fail(400, "That seat is outside the venue capacity.");
        if (occupied.has(seat)) fail(409, "One of those seats was just reserved. Select another.");
      }
    } else if (seats.length) fail(400, "This event has general admission, not assigned seats.");
    const chosenTicketType = event.ticketTypes.find((ticket) => ticket.name === input.tier.trim());
    if (!chosenTicketType) fail(400, "This ticket type is not available for this event.");
    const subtotal = chosenTicketType.price * input.quantity;
    const discount = 0;
    const fee = calculateServiceFee(subtotal, discount, event.serviceFeePercent);
    const now = new Date();
    const order: Order = {
      id: randomUUID(), eventId: event.id, eventTitle: event.title, eventImage: publicEventImage(event.id, event.image),
      eventDate: event.startsAt, venue: event.venue, tier: chosenTicketType.name, quantity: input.quantity, seats,
      subtotal, discount, fee, serviceFeePercent: event.serviceFeePercent, total: subtotal - discount, currency: "UGX", status: "held",
      createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + 600000).toISOString(), tickets: [],
      ...(event.travel ? { travel: event.travel } : {}),
    };
    await client.query("INSERT INTO viticket_orders(id,owner,event_id,status,data,expires_at) VALUES($1,$2,$3,$4,$5,$6)", [order.id, owner, event.id, order.status, JSON.stringify(order), order.expiresAt]);
    await client.query("COMMIT");
    return order;
  } catch (err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
}
export async function mutateOrder(owner: string, id: string, mutate: (order: Order) => void, effect?: TransactionalOrderEffect) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT event_id FROM viticket_orders WHERE id=$1 AND owner=$2", [id, owner]);
    if (!existing.rows[0]) fail(404, "Booking not found.");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [existing.rows[0].event_id]);
    const result = await client.query<OrderRow>("SELECT id,data,status,expires_at FROM viticket_orders WHERE id=$1 AND owner=$2 FOR UPDATE", [id, owner]);
    if (!result.rows[0]) fail(404, "Booking not found.");
    const order = orderView(result.rows[0]);
    mutate(order);
    await client.query("UPDATE viticket_orders SET data=$1,status=$2,expires_at=$3 WHERE id=$4 AND owner=$5", [
      JSON.stringify(order), order.status, new Date(order.expiresAt), id, owner,
    ]);
    if (effect) await effect(client as unknown as EffectClient, order);
    await client.query("COMMIT");
    return order;
  } catch (err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
}
export type VerifiedIdentity = { email: string; name: string };
type IdentityResolver = (owner: string) => Promise<VerifiedIdentity>;
export async function verifiedClerkIdentity(owner: string): Promise<VerifiedIdentity> {
  const user = await clerkClient.users.getUser(owner);
  const email = user.emailAddresses.find(e => e.id === user.primaryEmailAddressId && e.verification?.status === "verified")?.emailAddress;
  if (!email) fail(403, "Verify your account email before tickets can be issued.");
  const verifiedName = user.fullName?.trim() || user.username?.trim() || email.split("@")[0];
  return { email, name: verifiedName };
}
export async function verifyBuyerEmail(owner: string, requestedEmail: string) {
  const identity = await verifiedClerkIdentity(owner);
  if (requestedEmail.trim().toLowerCase() !== identity.email.toLowerCase()) fail(400, "Use your verified account email before submitting payment.");
  return identity;
}
export async function complete(
  owner: string,
  id: string,
  buyer: { name: string; email: string; phone: string },
  identityResolver: IdentityResolver = verifiedClerkIdentity,
  payment?: TicketPaymentSettlement,
) {
  const identity = await identityResolver(owner);
  if (buyer.email.trim().toLowerCase() !== identity.email.toLowerCase()) fail(400, "Use your verified account email for ticket checkout.");
  let issuedNow = false;
  const updated = await mutateOrder(owner, id, order => {
    if (order.status === "confirmed") return;
    if (order.status === "expired") fail(409, "Your 10-minute hold has expired. Please reserve again.");
    if (order.status !== "held") fail(409, "This booking cannot be confirmed.");
    order.status = "confirmed";
    if (payment) {
       const key = payment.method === "marzpay" ? "marzpay" : "nylonpay";
       Object.assign(order, { [key]: {
        state: "paid", reference: payment.reference, transactionId: payment.transactionId,
        ...(payment.paymentId ? { paymentId: payment.paymentId } : {}),
        ...(payment.method ? { method: payment.method } : {}),
      } });
    }
    issuedNow = true;
    order.tickets = Array.from({ length: order.quantity }, (_, index): Ticket => ({
      id: randomUUID(), orderId: order.id, eventId: order.eventId, eventTitle: order.eventTitle,
      eventDate: order.eventDate, venue: order.venue, tier: order.tier, seat: order.seats[index] ?? "General admission",
      code: createTicketCode(), attendeeName: identity.name, attendeeEmail: identity.email.toLowerCase(),
      attendeeUserId: owner, identityVerified: true,
      checkedIn: false, status: "valid",
      ...(order.travel ? { travel: order.travel } : {}),
    }));
  }, payment?.paymentId || payment?.method === "free" ? async (client, order) => {
    if (payment.method === "free") {
      const event = await client.query(
        "SELECT data->>'archived' AS archived FROM viticket_events WHERE id=$1",
        [order.eventId],
      );
      if (event.rows[0]?.archived === "true") {
        fail(409, "This event has been removed from public listings, so checkout is no longer available.");
      }
    }
    if (payment.paymentId) {
      const saved = await client.query(
        "UPDATE viticket_ticket_payments SET status='paid',provider_transaction_id=$1,message='Payment verified and tickets issued.',updated_at=NOW() WHERE id=$2 AND status IN ('initiating','processing','paid')",
        [payment.transactionId, payment.paymentId],
      );
      if (!saved.rowCount) fail(409, "This payment attempt is no longer active.");
      const event = await client.query(
        "SELECT owner FROM viticket_events WHERE id=$1 FOR SHARE",
        [order.eventId],
      );
      const organizerId = event.rows[0]?.owner;
      if (typeof organizerId === "string") {
        await createPaidTicketSettlements(client, {
          orderId: order.id,
          eventId: order.eventId,
          eventDate: order.eventDate,
          organizerId,
          buyerId: owner,
          ticketIds: order.tickets.map(ticket => ticket.id),
          amount: order.total,
          serviceFee: order.fee,
        });
      }
    }
  } : undefined);
  if (issuedNow && updated.status === "confirmed" && updated.tickets.length) {
    void sendPush(owner, { title: "Your viticket is ready", body: `${updated.eventTitle} · ${updated.quantity} ticket${updated.quantity === 1 ? "" : "s"} added to My tickets.`, url: "tickets" })
      .catch(err => logger.warn({ err, orderId: id }, "Could not send ticket-ready push notification"));
  }
  return updated;
}

function offlineSigningKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required for signed offline ticket lists.");
  const seed = createHmac("sha256", secret).update("viticket:offline-scan-manifest:v1").digest();
  return createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
}

export async function getOfflineManifest(owner: string, eventId: string, gate: string) {
  if (!gate.trim() || gate.length > 80) fail(400, "Choose a valid gate.");
  const event = await pool.query<{ owner: string | null; data: EventData }>("SELECT owner,data FROM viticket_events WHERE id=$1", [eventId]);
  if (!event.rows[0] || !event.rows[0].owner) fail(404, "Event not found.");
  const account = await pool.query<{ role: string }>("SELECT role FROM viticket_accounts WHERE id=$1", [owner]);
  const owns = event.rows[0].owner === owner && account.rows[0]?.role === "organizer";
  if (!owns) {
    const gateAssignment = await pool.query("SELECT 1 FROM viticket_gate_assignments WHERE user_id=$1 AND event_id=$2 AND gate=$3", [owner, eventId, gate]);
    const teamAssignment = await pool.query("SELECT 1 FROM viticket_event_team WHERE user_id=$1 AND event_id=$2 AND gate=$3 AND role='box_office'", [owner, eventId, gate]);
    if (!gateAssignment.rowCount && !teamAssignment.rowCount) fail(403, "You are not assigned to this event and gate.");
  }
  const orders = await pool.query<{ data: Order }>(
     "SELECT data FROM viticket_orders WHERE event_id=$1 AND status='confirmed' AND COALESCE(NULLIF(data->'nylonpay'->>'transactionId',''),NULLIF(data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(data->'nylonpay'->>'state',data->'marzpay'->>'state')='paid'",
    [eventId]);
  const tickets = orders.rows.flatMap(r => r.data.tickets)
    .filter(t => !t.checkedIn && t.status === "valid")
    .map(t => ({
      id: t.id, code: t.code, name: t.attendeeName, seat: t.seat, tier: t.tier,
      identityVerified: !!t.identityVerified,
    }));
  const issuedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  const payload = { eventId, eventTitle: event.rows[0].data.title, gate, issuedAt, expiresAt, tickets };
  const privateKey = offlineSigningKey();
  const publicKey = createPublicKey(privateKey).export({ format: "der", type: "spki" }).subarray(-32).toString("base64url");
  const signature = sign(null, Buffer.from(JSON.stringify(payload)), privateKey).toString("base64url");
  return { ...payload, publicKey, signature } as ReturnType<typeof GetOfflineManifestResponse.parse>;
}
export async function findTicket(owner: string, value: string) {
  const orders = await getOrders(owner);
  for (const order of orders) {
    const ticket = order.tickets.find(t => t.id === value || t.code === value);
    if (ticket) return ticket;
  }
  fail(404, "Ticket not found in your account.");
}

export async function requireOrganizer(owner: string) {
  const result = await pool.query("SELECT role FROM viticket_accounts WHERE id=$1", [owner]);
  if (result.rows[0]?.role !== "organizer") fail(403, "An organizer account is required.");
}

export async function getOrganizerOrders(owner: string) {
  await requireOrganizer(owner);
  const result = await pool.query<OrderRow>("SELECT o.* FROM viticket_orders o JOIN viticket_events e ON e.id=o.event_id JOIN viticket_accounts a ON a.id=o.owner WHERE e.owner=$1 AND (o.status='held' OR (COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid')) ORDER BY o.created_at DESC", [owner]);
  return result.rows.map(orderView);
}
export async function getEventOrders(eventId: string) {
  const result = await pool.query<OrderRow>("SELECT o.* FROM viticket_orders o JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL WHERE o.event_id=$1 AND (o.status='held' OR (COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid')) ORDER BY o.created_at DESC", [eventId]);
  return result.rows.map(orderView);
}

export async function checkIn(owner: string, input: { code: string; eventId: string; gate: string; scanId?: string }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.eventId]);
    const event = await client.query("SELECT owner FROM viticket_events WHERE id=$1", [input.eventId]);
    if (!event.rows[0] || !event.rows[0].owner) fail(404, "Event not found.");
    const organizer = await client.query("SELECT role FROM viticket_accounts WHERE id=$1", [owner]);
    const owns = organizer.rows[0]?.role === "organizer" && event.rows[0]?.owner === owner;
    if (!owns) {
      const grant = await client.query("SELECT id FROM viticket_gate_assignments WHERE user_id=$1 AND event_id=$2 AND gate=$3 FOR SHARE", [owner, input.eventId, input.gate]);
      if (!grant.rows[0]) {
        const teamGrant = await client.query("SELECT id FROM viticket_event_team WHERE user_id=$1 AND event_id=$2 AND role='box_office' AND gate=$3 FOR SHARE", [owner, input.eventId, input.gate]);
        if (!teamGrant.rows[0]) fail(403, "You are not assigned to this event and gate.");
      }
    }
    const result = await client.query<OrderRow>("SELECT o.* FROM viticket_orders o JOIN viticket_accounts a ON a.id=o.owner WHERE event_id=$1 AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid' AND EXISTS (SELECT 1 FROM jsonb_array_elements(o.data->'tickets') t WHERE t->>'code'=$2) FOR UPDATE OF o", [input.eventId, input.code.trim()]);
    const row = result.rows[0];
    if (!row) fail(404, "Ticket not found for this event.");
    const order = orderView(row);
    if (order.status !== "confirmed") fail(409, "This booking is not valid for check-in.");
    if (Date.parse(order.eventDate) < Date.now() - 86400000) fail(409, "This event has ended.");
    const ticket = order.tickets.find(t => t.code === input.code.trim()) as StoredTicket | undefined;
    if (!ticket) fail(404, "Ticket not found for this event.");
    if (ticket.checkedIn) {
      if (input.scanId && ticket.checkedInBy === owner && ticket.checkedInGate === input.gate && ticket.offlineScanId === input.scanId) {
        await client.query("COMMIT");
        return ticket;
      }
      fail(409, "Already checked in. This QR code cannot be used twice.");
    }
    ticket.checkedIn = true;
    ticket.status = "checked_in";
    Object.assign(ticket, { checkedInBy: owner, checkedInGate: input.gate, checkedInAt: new Date().toISOString(), ...(input.scanId ? { offlineScanId: input.scanId } : {}) });
    await client.query("UPDATE viticket_orders SET data=$1 WHERE id=$2", [JSON.stringify(order), order.id]);
    await client.query(
      `UPDATE viticket_ticket_settlements SET status='organizer_eligible',updated_at=NOW()
       WHERE ticket_id=$1 AND status IN ('awaiting_event','held')`,
      [ticket.id],
    );
    await client.query("COMMIT");
    return ticket;
  } catch (err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
}