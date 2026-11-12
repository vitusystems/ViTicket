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
} from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { accountContext } from "../middlewares/account";
import { clerkClient } from "@clerk/express";
import accountsRouter from "./accounts";
import { getEvents, getOrders, getOrganizerOrders, getEventOrders, checkIn, categories, saveEvent, reserve, mutateOrder, findTicket, fail } from "../lib/ticketing";
import { paymentConfig } from "../lib/marzpay";
import { ugandaDay } from "../lib/travel";
import { SITE_CONTENT_DEFAULTS } from "../lib/site-content";
import { createPrivateUploadUrl } from "../lib/objectStorage";
import { randomUUID } from "node:crypto";
import { getClerkProxyHost } from "../middlewares/clerkProxyMiddleware";
import { getTicketPaymentStatus, startTicketPayment } from "../lib/ticket-payments";

const router: IRouter = Router();
router.use(accountContext);
router.use(accountsRouter);
router.get("/travel", async (req, res): Promise<void> => {
  const query = ListTravelQueryParams.parse(req.query);
  if (query.date && (Number.isNaN(Date.parse(`${query.date}T00:00:00Z`)) ||
    new Date(`${query.date}T00:00:00Z`).toISOString().slice(0, 10) !== query.date)) {
    fail(400, "Choose a valid travel date.");
  }
  let trips = (await getEvents(res.locals.owner)).filter(e => e.travel && Date.parse(e.startsAt) > Date.now());
  if (query.kind) trips = trips.filter(e => e.travel?.kind === query.kind);
  if (query.origin) trips = trips.filter(e => e.travel?.origin.toLowerCase() === query.origin!.trim().toLowerCase());
  if (query.destination) trips = trips.filter(e => e.travel?.destination.toLowerCase() === query.destination!.trim().toLowerCase());
  if (query.date) trips = trips.filter(e => ugandaDay(e.startsAt) === query.date);
  res.json(ListTravelResponse.parse(trips));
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
  let events = (await getEvents(res.locals.owner)).filter(e => !e.travel && ((e as { visibility?: string }).visibility !== "hidden" || e.isOwned));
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
  if (!event || ((event as { visibility?: string }).visibility === "hidden" && !event.isOwned)) fail(404, "Event not found.");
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
  const events = (await getEvents(res.locals.owner)).filter(e => !e.travel && (e as { visibility?: string }).visibility !== "hidden");
  res.json(GetDiscoveryResponse.parse({
    eventCount: events.length, cities: [...new Set(events.map(e => e.city))],
    categories, featured: events.filter(e => e.featured),
  }));
});
router.get("/orders", async (_req, res): Promise<void> => {
  res.json(ListOrdersResponse.parse(await getOrders(res.locals.owner)));
});
router.post("/orders", async (req, res): Promise<void> => {
  if ((await paymentConfig()).mode !== "live") {
    fail(503, "Checkout is temporarily unavailable while live payment access is verified.");
  }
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
  const host = getClerkProxyHost(req);
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = process.env.NODE_ENV === "production" || forwardedProto === "https" ? "https" : req.protocol;
  const callbackUrl = host ? `${protocol}://${host}/api/webhooks/marzpay` : "";
  const result = await startTicketPayment(res.locals.owner, id, input.phoneNumber ?? "", callbackUrl);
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
    [events, orders] = await Promise.all([getEvents(owner), getOrganizerOrders(owner)]);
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
  const paidSales = settledSales.reduce((s, o) => s + o.subtotal - o.discount, 0);
  const serviceFees = settledSales.reduce((s, o) => s + o.fee, 0);
  res.json(GetOrganizerSummaryResponse.parse({
    revenue: Math.max(0, paidSales - serviceFees), grossSales: paidSales, serviceFees,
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
  res.json(CheckInTicketResponse.parse(await checkIn(res.locals.owner, input)));
});

export default router;
