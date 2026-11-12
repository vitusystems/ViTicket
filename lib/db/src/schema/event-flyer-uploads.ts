import { integer, pgTable, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const eventFlyerUploadsTable = pgTable("viticket_event_flyer_uploads", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  objectPath: text("object_path").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("viticket_event_flyer_path_unique").on(table.objectPath),
  index("viticket_event_flyer_owner_idx").on(table.owner, table.createdAt),
]);

export const insertEventFlyerUploadSchema = createInsertSchema(eventFlyerUploadsTable);
export type EventFlyerUpload = typeof eventFlyerUploadsTable.$inferSelect;
