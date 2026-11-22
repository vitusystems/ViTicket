import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { accountsTable } from "./accounts";

export const presenceSessionsTable = pgTable("viticket_presence_sessions", {
  sessionHash: text("session_hash").primaryKey(),
  accountId: text("account_id").references(() => accountsTable.id, { onDelete: "cascade" }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("viticket_presence_last_seen_idx").on(table.lastSeenAt),
  index("viticket_presence_account_last_seen_idx").on(table.accountId, table.lastSeenAt),
]);
