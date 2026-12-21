import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const organizerProfilesTable = pgTable("viticket_organizer_profiles", {
  owner: text("owner").primaryKey(),
  displayName: text("display_name").notNull(),
  description: text("description").notNull().default(""),
  website: text("website"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OrganizerProfile = typeof organizerProfilesTable.$inferSelect;
