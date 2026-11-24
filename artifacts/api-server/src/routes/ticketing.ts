import { Router, type IRouter } from "express";
import {
  ListEventsQueryParams, ListEventsResponse, GetEventParams, GetEventResponse,
  CreateEventBody, CreateEventResponse, UpdateEventBody, UpdateEventResponse,
  GetDiscoveryResponse, ListOrdersResponse, ReserveTicketsBody, ReserveTicketsResponse,
  TransferTicketBody, TransferTicketResponse,
  RequestRefundBody, RequestRefundResponse, GetOrganizerSummaryResponse,
  ListAttendeesQueryParams, ListAttendeesResponse, CheckInTicketBody, CheckInTicketResponse,
  GetPaymentConfigResponse,
  ListTravelQueryParams, ListTravelResponse, GetSiteContentResponse,
  CreateEventFlyerUploadBody, CreateEventFlyerUploadResponse,
  GetTicketPaymentStatusParams, GetTicketPaymentStatusResponse,
  StartTicketPaymentParams, StartTicketPaymentBody, StartTicketPaymentResponse,
  SetTicketRefundNumberBody, SetTicketRefundNumberResponse,
} from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { accountContext } from "../middlewares/account";
import { clerkClient } from "@clerk/express";
import accountsRouter from "./accounts";
import { getEvents, getOrders, getOrganizerOrders, getEventOrders, checkIn, categories, saveEvent, reserve, mutateOrder, findTicket, fail } from "../lib/ticketing";
import { paymentConfig } from "../lib/nylonpay";
import { SITE_CONTENT_DEFAULTS } from "../lib/site-content";
import { createPrivateUploadUrl } from "../lib/objectStorage";
import { randomUUID } from "node:crypto";
import { getTicketPaymentStatus, startTicketPayment } from "../lib/ticket-payments";
import { releaseUnusedTicketToOrganizer, saveTicketRefundNumber } from "../lib/ticket-settlements";
import { attemptAutomaticOrganizerPayout } from "../lib/organizer-payouts";
import { logger } from "../lib/logger";

const router: IRouter = Router();
router.use(accountContext);
router.use(accountsRouter);
router.get("/travel", async (req, res): Promise<void> => {
  ListTravelQueryParams.parse(req.query);
  res.json(ListTravelResponse.parse([]));
});
router.get("/payments/config", async (_req, res): Promise<void> => {
  res.json(GetPaymentConfigResponse.parse(await paymentConfig()));
});
router.get("/site-content", async (_req, res): Promise<void> => {
  const result = await pool.query("SELECT data FROM viticket_site_content WHERE key='home'");
  res.json(GetSiteContentResponse.parse(result.rows[0]?.data ?? SITE_CONTENT_DEFAULTS));
});
router.get("/events", async (req, res): Promise<void> => {
  const query = ListEventsQueryParams.parse(req.query);
  let events = (await getEvents(res.locals.owner)).filter(e => !e.archived && !e.travel && ((e as { visibility?: string }).visibility !== "hidden" || e.isOwned));
  if (query.search) {
    const search = query.search.toLowerCase();
    events = events.filter(e => `${e.title} ${e.venue} ${e.city} ${e.description}`.toLowerCase().includes(search));
  }
  if (query.category && query.category !== "All") events = events.filter(e => e.category === query.category);
  if (query.city && query.city !== "All") events = events.filter(e => e.city === query.city);
  res.json(ListEventsResponse.parse(events));
});
router.post("/events/flyer-upload-url", async (req, res): Promise<void> => {
  const input = CreateEventFlyerUploadBody.parse(req.body);
  if (!["image/jpeg", "image/png", "image/webp"].includes(input.contentType) || input.size > 10 * 1024 * 1024) {
    fail(400, "Upload a JPEG, PNG or WebP flyer up to 10 MB.");
  }
  const { uploadURL, objectPath } = await createPrivateUploadUrl("event-flyers");
  await pool.query(
    "INSERT INTO viticket_event_flyer_uploads(id,owner,object_path,content_type,size) VALUES($1,$2,$3,$4,$5)",
    [randomUUID(), res.locals.owner, objectPath, input.contentType, input.size],
  );
  res.json(CreateEventFlyerUploadResponse.parse({ uploadURL, objectPath }));
});
router.get("/events/:id", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  const event = (await getEvents(res.locals.owner)).find(e => e.id === id);
  if (!event || event.archived || ((event as { visibility?: string }).visibility === "hidden" && !event.isOwned)) fail(404, "Event not found.");
  res.json(GetEventResponse.parse(event));
});
router.post("/events", async (req, res): Promise<void> => {
  const parsed = CreateEventBody.parse(req.body);
  const event = await saveEvent(res.locals.owner, { ...parsed, startsAt: parsed.startsAt.toISOString() });
  res.status(201).json(CreateEventResponse.parse(event));
});
router.put("/events/:id", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  const parsed = UpdateEventBody.parse(req.body);
  const event = await saveEvent(res.locals.owner, { ...parsed, startsAt: parsed.startsAt.toISOString() }, id);
  res.json(UpdateEventResponse.parse(event));
});
router.get("/discovery", async (_req, res): Promise<void> => {
  const events = (await getEvents(res.locals.owner)).filter(e => !e.archived && !e.travel && (e as { visibility?: string }).visibility !== "hidden");
  res.json(GetDiscoveryResponse.parse({
    eventCount: events.length, cities: [...new Set(events.map(e => e.city))],
    categories, featured: events.filter(e => e.featured),
  }));
});
router.get("/orders", async (_req, res): Promise<void> => {
  res.json(ListOrdersResponse.parse(await getOrders(res.locals.owner)));
});
router.post("/orders", async (req, res): Promise<void> => {
  const payments = await paymentConfig();
  if (!payments.configured) fail(503, payments.message);
  const input = ReserveTicketsBody.parse(req.body);
  res.status(201).json(ReserveTicketsResponse.parse(await reserve(res.locals.owner, input)));
});
router.get("/orders/:id/payment", async (req, res): Promise<void> => {
  const { id } = GetTicketPaymentStatusParams.parse(req.params);
  res.json(GetTicketPaymentStatusResponse.parse(await getTicketPaymentStatus(res.locals.owner, id)));
});
router.post("/orders/:id/payment", async (req, res): Promise<void> => {
  const { id } = StartTicketPaymentParams.parse(req.params);
  const input = StartTicketPaymentBody.parse(req.body);
  const result = await startTicketPayment(res.locals.owner, id, input.phoneNumber ?? "");
  res.json(StartTicketPaymentResponse.parse(result));
});
router.post("/tickets/:id/transfer", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  const input = TransferTicketBody.parse(req.body);
  const ticket = await findTicket(res.locals.owner, id);
  const recipients = await clerkClient.users.getUserList({ emailAddress: [input.email.trim().toLowerCase()] });
  const recipient = recipients.data.find(u => u.emailAddresses.some(e => e.emailAddress.toLowerCase() === input.email.trim().toLowerCase() && e.verification?.status === "verified"));
  if (!recipient) fail(400, "Ticket transfers are limited to an existing account with a verified email address.");
  const recipientName = recipient.fullName?.trim() || recipient.username?.trim() || input.name.trim();
  const order = await mutateOrder(res.locals.owner, ticket.orderId, order => {
    if (order.status !== "confirmed") fail(409, "Only confirmed bookings can be transferred.");
    const target = order.tickets.find(t => t.id === id)!;
    if (target.checkedIn) fail(409, "A checked-in ticket cannot be transferred.");
    target.attendeeName = recipientName;
    target.attendeeEmail = input.email.trim().toLowerCase();
    target.identityVerified = true;
    target.attendeeUserId = recipient.id;
  });
  res.json(TransferTicketResponse.parse(order.tickets.find(t => t.id === id)));
});
router.post("/tickets/:id/release", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  await releaseUnusedTicketToOrganizer(res.locals.owner, id);
  const ticket = (await getOrders(res.locals.owner)).flatMap(order => order.tickets).find(item => item.id === id);
  if (!ticket) fail(404, "Ticket not found in your account.");
  void attemptAutomaticOrganizerPayoutForTicket(ticket.eventId);
  res.json(TransferTicketResponse.parse(ticket));
});
router.post("/orders/:id/refund-number", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  const input = SetTicketRefundNumberBody.parse(req.body);
  res.json(SetTicketRefundNumberResponse.parse(await saveTicketRefundNumber(res.locals.owner, id, input.phoneNumber)));
});
router.post("/orders/:id/refund", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  const input = RequestRefundBody.parse(req.body);
  const order = await mutateOrder(res.locals.owner, id, order => {
    if (order.status === "refund_requested") return;
    if (order.status !== "confirmed") fail(409, "Only confirmed bookings can request a refund.");
    if (order.tickets.some(t => t.checkedIn)) fail(409, "A booking with checked-in tickets cannot request a refund.");
    order.status = "refund_requested";
    for (const ticket of order.tickets) ticket.status = "refund_requested";
    Object.assign(order, { refundReason: input.reason });
  });
  res.json(RequestRefundResponse.parse(order));
});
router.get("/organizer/summary", async (req, res): Promise<void> => {
  const owner = res.locals.owner;
  const eventId = typeof req.query.eventId === "string" ? req.query.eventId : "";
  let events: Awaited<ReturnType<typeof getEvents>>;
  let orders: Awaited<ReturnType<typeof getOrganizerOrders>>;
  if (res.locals.role === "organizer") {
    [events, orders] = await Promise.all([
      getEvents(owner).then(items => items.filter(event => !event.archived)),
      getOrganizerOrders(owner),
    ]);
    if (eventId) {
      events = events.filter(e => e.id === eventId && e.isOwned);
      orders = orders.filter(o => o.eventId === eventId);
    }
  } else {
    if (!eventId) fail(400, "Choose the event assigned to your finance role.");
    const allowed = await pool.query("SELECT 1 FROM viticket_event_team WHERE user_id=$1 AND event_id=$2 AND role='finance'", [owner, eventId]);
    if (!allowed.rowCount) fail(403, "You do not have finance access to this event.");
    const [allEvents, eventOrders] = await Promise.all([getEvents(owner), getEventOrders(eventId)]);
    events = allEvents.filter(e => e.id === eventId);
    orders = eventOrders;
  }
  const confirmed = orders.filter(o => ["confirmed", "refund_requested"].includes(o.status));
  const settledSales = orders.filter(o => o.status === "confirmed");
  const tickets = confirmed.flatMap(o => o.tickets);
  const ledger = await pool.query<{ gross: string; fees: string; revenue: string; held: string }>(
    `SELECT
       COALESCE(SUM(amount) FILTER (WHERE status<>'refunded'),0)::text AS gross,
       COALESCE(SUM(service_fee) FILTER (WHERE status IN ('organizer_eligible','organizer_processing','organizer_paid','legacy_settled')),0)::text AS fees,
       COALESCE(SUM(organizer_amount) FILTER (WHERE status IN ('organizer_eligible','organizer_processing','organizer_paid','legacy_settled')),0)::text AS revenue,
       COALESCE(SUM(amount) FILTER (WHERE status IN ('awaiting_event','held','refund_due','refund_processing','refund_number_required')),0)::text AS held
     FROM viticket_ticket_settlements
     WHERE organizer_id=$1 AND ($2::text IS NULL OR event_id=$2)`,
    [owner, eventId || null],
  );
  const grossSales = Number(ledger.rows[0]?.gross ?? 0);
  const serviceFees = Number(ledger.rows[0]?.fees ?? 0);
  const organizerRevenue = Number(ledger.rows[0]?.revenue ?? 0);
  const heldAmount = Number(ledger.rows[0]?.held ?? 0);
  res.json(GetOrganizerSummaryResponse.parse({
    revenue: organizerRevenue, grossSales, serviceFees, heldAmount,
    ticketCount: tickets.length, checkedInCount: tickets.filter(t => t.checkedIn).length,
    eventCount: events.filter(e => e.isOwned).length,
    refundCount: orders.filter(o => o.status === "refund_requested").length,
    events: events.filter(e => res.locals.role === "organizer" ? e.isOwned : e.id === eventId),
    recentOrders: res.locals.role === "organizer" ? orders.slice(0, 10) : [],
  }));
});
router.get("/organizer/attendees", async (req, res): Promise<void> => {
  const query = ListAttendeesQueryParams.parse(req.query);
  let tickets: ReturnType<typeof ListAttendeesResponse.parse>;
  if (res.locals.role === "organizer") {
    tickets = (await getOrganizerOrders(res.locals.owner)).flatMap(o => o.tickets);
    if (query.eventId) tickets = tickets.filter(t => t.eventId === query.eventId);
  } else {
    if (!query.eventId) fail(400, "Choose the event assigned to your guest-list role.");
    const allowed = await pool.query("SELECT 1 FROM viticket_event_team WHERE user_id=$1 AND event_id=$2 AND role='event_manager'", [res.locals.owner, query.eventId]);
    if (!allowed.rowCount) fail(403, "You do not have guest-list access to this event.");
    tickets = (await getEventOrders(query.eventId)).flatMap(o => o.tickets);
  }
  if (query.search) {
    const search = query.search.toLowerCase();
    tickets = tickets.filter(t => `${t.attendeeName} ${t.attendeeEmail} ${t.code}`.toLowerCase().includes(search));
  }
  res.json(ListAttendeesResponse.parse(tickets));
});
router.post("/check-in", async (req, res): Promise<void> => {
  const input = CheckInTicketBody.parse(req.body);
  const ticket = await checkIn(res.locals.owner, input);
  void attemptAutomaticOrganizerPayoutForTicket(input.eventId);
  res.json(CheckInTicketResponse.parse(ticket));
});

async function attemptAutomaticOrganizerPayoutForTicket(eventId: string) {
  try {
    const event = await pool.query<{ owner: string | null }>("SELECT owner FROM viticket_events WHERE id=$1", [eventId]);
    const organizerId = event.rows[0]?.owner;
    if (organizerId) await attemptAutomaticOrganizerPayout(organizerId);
  } catch (error) {
    logger.warn({ err: error, eventId }, "Ticket settlement needs reconciliation");
  }
}

export default router;
