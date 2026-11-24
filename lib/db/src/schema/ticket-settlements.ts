import { pgTable, text, integer, boolean, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { ordersTable } from "./orders";
import { eventsTable } from "./events";

export const ticketSettlementsTable = pgTable("viticket_ticket_settlements", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id").notNull(),
  orderId: text("order_id").notNull().references(() => ordersTable.id),
  eventId: text("event_id").notNull().references(() => eventsTable.id),
  organizerId: text("organizer_id").notNull(),
  buyerId: text("buyer_id").notNull(),
  amount: integer("amount").notNull(),
  serviceFee: integer("service_fee").notNull(),
  organizerAmount: integer("organizer_amount").notNull(),
  eventDate: timestamp("event_date", { withTimezone: true }).notNull(),
  refundDeadline: timestamp("refund_deadline", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("awaiting_event"),
  payoutRequestId: text("payout_request_id"),
  payoutRetryAt: timestamp("payout_retry_at", { withTimezone: true }),
  refundRetryAt: timestamp("refund_retry_at", { withTimezone: true }),
  legacy: boolean("legacy").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("viticket_ticket_settlement_ticket_unique").on(table.ticketId),
  index("viticket_ticket_settlement_organizer_status_idx").on(table.organizerId, table.status),
  index("viticket_ticket_settlement_refund_due_idx").on(table.status, table.refundDeadline),
  index("viticket_ticket_settlement_order_idx").on(table.orderId),
]);

export const ticketSettlementControlTable = pgTable("viticket_ticket_settlement_control", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketRefundPayoutsTable = pgTable("viticket_ticket_refund_payouts", {
  id: text("id").primaryKey(),
  settlementId: text("settlement_id").notNull().references(() => ticketSettlementsTable.id),
  reference: text("reference").notNull(),
  providerTransactionId: text("provider_transaction_id"),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("UGX"),
  status: text("status").notNull().default("processing"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("viticket_ticket_refund_payout_reference_unique").on(table.reference),
  index("viticket_ticket_refund_payout_settlement_idx").on(table.settlementId, table.createdAt),
  index("viticket_ticket_refund_payout_status_idx").on(table.status, table.updatedAt),
]);
