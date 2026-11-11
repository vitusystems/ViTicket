import { pgTable, text, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import type { z } from "zod/v4";

export const ordersTable = pgTable("viticket_orders", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  eventId: text("event_id").notNull().references(() => eventsTable.id),
  status: text("status").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("viticket_orders_owner_idx").on(table.owner),
  index("viticket_orders_inventory_idx").on(table.owner, table.eventId, table.status),
]);
import { eventsTable } from "./events";
export const insertOrderSchema = createInsertSchema(ordersTable);
export type InsertOrder = z.infer<typeof insertOrderSchema>;
