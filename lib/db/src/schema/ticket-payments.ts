import { integer, pgTable, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { ordersTable } from "./orders";

export const ticketPaymentsTable = pgTable("viticket_ticket_payments", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull().references(() => ordersTable.id),
  reference: text("reference").notNull(),
  providerTransactionId: text("provider_transaction_id"),
  status: text("status").notNull().default("initiating"),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("UGX"),
  refundPhoneCiphertext: text("refund_phone_ciphertext"),
  message: text("message"),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("viticket_ticket_payment_reference_unique").on(table.reference),
  uniqueIndex("viticket_ticket_payment_transaction_unique").on(table.providerTransactionId),
  index("viticket_ticket_payment_order_idx").on(table.orderId, table.createdAt),
  index("viticket_ticket_payment_status_idx").on(table.status, table.updatedAt),
]);

export const insertTicketPaymentSchema = createInsertSchema(ticketPaymentsTable);
export type TicketPayment = typeof ticketPaymentsTable.$inferSelect;
