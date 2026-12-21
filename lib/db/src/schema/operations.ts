import { pgTable, text, integer, timestamp, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const eventTeamTable = pgTable("viticket_event_team", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull(),
  userId: text("user_id").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull(),
  gate: text("gate"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("viticket_event_team_unique").on(t.eventId, t.userId, t.role),
  index("viticket_event_team_user_idx").on(t.userId, t.eventId),
]);

export const pushSubscriptionsTable = pgTable("viticket_push_subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  endpoint: text("endpoint").notNull(),
  subscription: jsonb("subscription").$type<{ endpoint: string; keys: { p256dh: string; auth: string } }>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("viticket_push_user_endpoint").on(t.userId, t.endpoint),
  index("viticket_push_user_idx").on(t.userId),
]);

export const payoutRequestsTable = pgTable("viticket_payout_requests", {
  id: text("id").primaryKey(),
  organizerId: text("organizer_id").notNull(),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("UGX"),
  phone: text("phone").notNull(),
  reference: text("reference").notNull().unique(),
  providerId: text("provider_id"),
  payoutMode: text("payout_mode").notNull().default("automatic"),
  status: text("status").notNull().default("processing"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("viticket_payout_organizer_idx").on(t.organizerId, t.createdAt)]);

// Keep these records after the requested account is deleted for an admin audit trail.
export const accountDeletionRequestsTable = pgTable("viticket_account_deletion_requests", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  status: text("status").notNull().default("pending"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  completedBy: text("completed_by"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, t => [
  uniqueIndex("viticket_account_deletion_pending_user_idx").on(t.userId).where(sql`${t.status} = 'pending'`),
  index("viticket_account_deletion_status_requested_idx").on(t.status, t.requestedAt),
]);

export const offlineCheckInsTable = pgTable("viticket_offline_checkins", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull(),
  gate: text("gate").notNull(),
  scannerId: text("scanner_id").notNull(),
  scanCode: text("scan_code").notNull(),
  result: text("result").notNull(),
  scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("viticket_offline_scan_id").on(t.id),
  index("viticket_offline_event_idx").on(t.eventId, t.syncedAt),
]);
