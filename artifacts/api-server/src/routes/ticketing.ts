import { Router, type IRouter } from "express";
import {
  ListEventsQueryParams, ListEventsResponse, GetEventParams, GetEventResponse,
  CreateEventBody, CreateEventResponse, UpdateEventBody, UpdateEventResponse,
  GetDiscoveryResponse, ListOrdersResponse, ReserveTicketsBody, ReserveTicketsResponse,
  CompleteDemoOrderBody, CompleteDemoOrderResponse, TransferTicketBody, TransferTicketResponse,
  RequestRefundBody, RequestRefundResponse, GetOrganizerSummaryResponse,
  ListAttendeesQueryParams, ListAttendeesResponse, CheckInTicketBody, CheckInTicketResponse,
  GetPaymentConfigResponse, PayWithMarzpayBody, PayWithMarzpayResponse,
  ListTravelQueryParams, ListTravelResponse,
} from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { accountContext } from "../middlewares/account";
import { clerkClient } from "@clerk/express";
import accountsRouter from "./accounts";
import { getEvents, getOrders, getOrganizerOrders, getEventOrders, checkIn, categories, saveEvent, reserve, complete, mutateOrder, findTicket, fail, verifyBuyerEmail } from "../lib/ticketing";
import { paymentConfig, sandboxCollection } from "../lib/marzpay";
import { ugandaDay } from "../lib/travel";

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
router.get("/payments/config", (_req, res): void => {
  res.json(GetPaymentConfigResponse.parse(paymentConfig()));
});
router.post("/orders/:id/marzpay", async (req, res): Promise<void> => {
  if (process.env.NODE_ENV === "production" && String(paymentConfig().mode) !== "live") {
    fail(503, "Live MarzPay checkout is not verified for this production account.");
  }
  const { id } = GetEventParams.parse(req.params);
  const buyer = PayWithMarzpayBody.parse(req.body);
  await verifyBuyerEmail(res.locals.owner, buyer.email);
  res.json(PayWithMarzpayResponse.parse(await sandboxCollection(res.locals.owner, id, buyer)));
});

router.get("/events", async (req, res): Promise<void> => {
  const query = ListEventsQueryParams.parse(req.query);
  let events = (await getEvents(res.locals.owner)).filter(e => !e.travel);
  if (query.search) {
    const search = query.search.toLowerCase();
    events = events.filter(e => `${e.title} ${e.venue} ${e.city} ${e.description}`.toLowerCase().includes(search));
  }
  if (query.category && query.category !== "All") events = events.filter(e => e.category === query.category);
  if (query.city && query.city !== "All") events = events.filter(e => e.city === query.city);
  res.json(ListEventsResponse.parse(events));
});
router.get("/events/:id", async (req, res): Promise<void> => {
  const { id } = GetEventParams.parse(req.params);
  const event = (await getEvents(res.locals.owner)).find(e => e.id === id);
  if (!event) fail(404, "Event not found.");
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
  const events = (await getEvents(res.locals.owner)).filter(e => !e.travel);
  res.json(GetDiscoveryResponse.parse({
    eventCount: events.length, cities: [...new Set(events.map(e => e.city))],
    categories, featured: events.filter(e => e.featured),
  }));
});
router.get("/orders", async (_req, res): Promise<void> => {
  res.json(ListOrdersResponse.parse(await getOrders(res.locals.owner)));
});
router.post("/orders", async (req, res): Promise<void> => {
  if (process.env.NODE_ENV === "production" && String(paymentConfig().mode) !== "live") {
    fail(503, "Ticket checkout is paused until live MarzPay payments are verified.");
  }
  const input = ReserveTicketsBody.parse(req.body);
  res.status(201).json(ReserveTicketsResponse.parse(await reserve(res.locals.owner, input)));
});
router.post("/orders/:id/complete", async (req, res): Promise<void> => {
  if (process.env.NODE_ENV === "production") {
    fail(503, "Demo booking completion is disabled in production. Use verified live checkout.");
  }
  const { id } = GetEventParams.parse(req.params);
  const buyer = CompleteDemoOrderBody.parse(req.body);
  const order = await complete(res.locals.owner, id, buyer);
  res.json(CompleteDemoOrderResponse.parse(order));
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
  const tickets = confirmed.flatMap(o => o.tickets);
  res.json(GetOrganizerSummaryResponse.parse({
    revenue: confirmed.filter(o => o.status === "confirmed").reduce((s, o) => s + o.subtotal - o.discount, 0),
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
