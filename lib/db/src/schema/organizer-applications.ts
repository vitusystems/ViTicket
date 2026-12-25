import { pgTable, text, integer, timestamp, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const organizerApplicationsTable = pgTable("viticket_organizer_applications", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  status: text("status").notNull().default("pending_payment"),
  feeStatus: text("fee_status").notNull().default("pending"),
  feeAmount: integer("fee_amount").notNull().default(50000),
  paymentReference: text("payment_reference"),
  paymentTransactionId: text("payment_transaction_id"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  adminNote: text("admin_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("viticket_organizer_application_owner_unique").on(table.owner),
  uniqueIndex("viticket_organizer_application_payment_reference_unique").on(table.paymentReference),
  index("viticket_organizer_application_status_idx").on(table.status, table.createdAt),
]);

export const organizerFeeAdjustmentsTable = pgTable("viticket_organizer_fee_adjustments", {
  id: text("id").primaryKey(),
  applicationId: text("application_id").notNull(),
  previousAmount: integer("previous_amount").notNull(),
  newAmount: integer("new_amount").notNull(),
  adjustedBy: text("adjusted_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("viticket_organizer_fee_adjustment_application_idx").on(table.applicationId, table.createdAt),
]);

export const organizerUploadsTable = pgTable("viticket_organizer_uploads", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  objectPath: text("object_path").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("viticket_organizer_upload_path_unique").on(table.objectPath),
  index("viticket_organizer_upload_owner_idx").on(table.owner, table.createdAt),
]);

export const siteContentTable = pgTable("viticket_site_content", {
  key: text("key").primaryKey(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizerFeePaymentsTable = pgTable("viticket_organizer_fee_payments", {
  id: text("id").primaryKey(),
  applicationId: text("application_id").notNull().references(() => organizerApplicationsTable.id),
  reference: text("reference").notNull(),
  providerTransactionId: text("provider_transaction_id"),
  status: text("status").notNull().default("pending"),
  amount: integer("amount").notNull().default(50000),
  phoneCiphertext: text("phone_ciphertext"),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("viticket_organizer_fee_reference_unique").on(table.reference),
  index("viticket_organizer_fee_application_idx").on(table.applicationId, table.createdAt),
]);

export const insertOrganizerApplicationSchema = createInsertSchema(organizerApplicationsTable);
export const insertOrganizerFeeAdjustmentSchema = createInsertSchema(organizerFeeAdjustmentsTable);
export const insertOrganizerUploadSchema = createInsertSchema(organizerUploadsTable);
export const insertSiteContentSchema = createInsertSchema(siteContentTable);
export const insertOrganizerFeePaymentSchema = createInsertSchema(organizerFeePaymentsTable);

export type OrganizerApplication = typeof organizerApplicationsTable.$inferSelect;
export type OrganizerFeeAdjustment = typeof organizerFeeAdjustmentsTable.$inferSelect;
export type OrganizerUpload = typeof organizerUploadsTable.$inferSelect;
export type SiteContent = typeof siteContentTable.$inferSelect;
export type OrganizerFeePayment = typeof organizerFeePaymentsTable.$inferSelect;
