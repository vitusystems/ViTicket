import { date, index, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

export const siteVisitRoutesDailyTable = pgTable("viticket_site_visit_routes_daily", {
  visitDate: date("visit_date", { mode: "string" }).notNull(),
  channel: text("channel").notNull(),
  route: text("route").notNull(),
  visits: integer("visits").notNull().default(0),
}, (table) => [
  uniqueIndex("viticket_site_visit_routes_daily_key").on(table.visitDate, table.channel, table.route),
  index("viticket_site_visit_routes_daily_date_idx").on(table.visitDate),
]);

export const siteVisitVisitorsDailyTable = pgTable("viticket_site_visit_visitors_daily", {
  visitDate: date("visit_date", { mode: "string" }).notNull(),
  channel: text("channel").notNull(),
  visitorHash: text("visitor_hash").notNull(),
}, (table) => [
  uniqueIndex("viticket_site_visit_visitors_daily_key").on(table.visitDate, table.channel, table.visitorHash),
  index("viticket_site_visit_visitors_daily_date_idx").on(table.visitDate),
]);
