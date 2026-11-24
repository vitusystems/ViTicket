import { index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { eventsTable } from "./events";

export const accountsTable = pgTable("viticket_accounts", {
  id: text("id").primaryKey(),
  role: text("role").notNull().default("buyer"),
  serviceFeeBasisPoints: integer("service_fee_basis_points").notNull().default(600),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const insertAccountSchema = createInsertSchema(accountsTable);
export type Account = typeof accountsTable.$inferSelect;

export const organizerServiceFeeAdjustmentsTable = pgTable("viticket_organizer_service_fee_adjustments", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  previousBasisPoints: integer("previous_basis_points").notNull(),
  newBasisPoints: integer("new_basis_points").notNull(),
  adjustedBy: text("adjusted_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index("viticket_service_fee_adjustments_user_idx").on(t.userId, t.createdAt),
]);
export const insertOrganizerServiceFeeAdjustmentSchema = createInsertSchema(organizerServiceFeeAdjustmentsTable);
export type OrganizerServiceFeeAdjustment = typeof organizerServiceFeeAdjustmentsTable.$inferSelect;

export const gateAssignmentsTable = pgTable("viticket_gate_assignments", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().references(() => eventsTable.id),
  userId: text("user_id").notNull(),
  email: text("email").notNull(),
  gate: text("gate").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("viticket_gate_user_event_gate").on(t.eventId, t.userId, t.gate)]);
export const insertGateAssignmentSchema = createInsertSchema(gateAssignmentsTable);
export type GateAssignment = typeof gateAssignmentsTable.$inferSelect;
