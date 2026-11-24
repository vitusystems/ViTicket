import { createHmac } from "node:crypto";
import { pool } from "@workspace/db";

interface SiteVisitDatabaseClient {
  query: (query: string, values?: any[]) => Promise<{ rows: any[] }>;
}
export const SITE_VISIT_RETENTION_DAYS = 400;
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
let lastCleanupAt = 0;

export const WEB_VISIT_ROUTES = [
  "home", "events", "event_detail", "travel", "travel_detail", "help", "documentation", "sign_in", "sign_up",
] as const;
export const MOBILE_VISIT_ROUTES = [
  "discover", "events", "event_detail", "travel", "saved", "tickets", "account", "checkout", "ticket_detail", "sign_in", "sign_up",
] as const;

export type SiteVisitChannel = "web" | "mobile";
export type SiteVisitRoute = typeof WEB_VISIT_ROUTES[number] | typeof MOBILE_VISIT_ROUTES[number];

export function isAllowedSiteVisitRoute(channel: SiteVisitChannel, route: SiteVisitRoute) {
  return channel === "web"
    ? (WEB_VISIT_ROUTES as readonly string[]).includes(route)
    : (MOBILE_VISIT_ROUTES as readonly string[]).includes(route);
}

export function hashSiteVisitorId(visitorId: string, channel: SiteVisitChannel) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Site visit analytics are not configured.");
  return createHmac("sha256", secret)
    .update("viticket-site-visitor-v1:")
    .update(channel)
    .update(":")
    .update(visitorId)
    .digest("hex");
}

export function getKampalaVisitDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function removeOldSiteVisitData() {
  const now = Date.now();
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  await pool.query(
    `DELETE FROM viticket_site_visit_routes_daily
     WHERE visit_date < ((NOW() AT TIME ZONE 'Africa/Kampala')::date - $1::integer)`,
    [SITE_VISIT_RETENTION_DAYS],
  );
  await pool.query(
    `DELETE FROM viticket_site_visit_visitors_daily
     WHERE visit_date < ((NOW() AT TIME ZONE 'Africa/Kampala')::date - $1::integer)`,
    [SITE_VISIT_RETENTION_DAYS],
  );
  lastCleanupAt = now;
}

export async function insertSiteVisit(client: SiteVisitDatabaseClient, input: {
  visitorId: string;
  channel: SiteVisitChannel;
  route: SiteVisitRoute;
}) {
  if (!isAllowedSiteVisitRoute(input.channel, input.route)) {
    throw new Error("The selected screen is not valid for this app.");
  }
  const visitDate = getKampalaVisitDate();
  const visitorHash = hashSiteVisitorId(input.visitorId, input.channel);
  await client.query(
    `INSERT INTO viticket_site_visit_visitors_daily(visit_date,channel,visitor_hash)
     VALUES($1,$2,$3)
     ON CONFLICT(visit_date,channel,visitor_hash) DO NOTHING`,
    [visitDate, input.channel, visitorHash],
  );
  await client.query(
    `INSERT INTO viticket_site_visit_routes_daily(visit_date,channel,route,visits)
     VALUES($1,$2,$3,1)
     ON CONFLICT(visit_date,channel,route) DO UPDATE
       SET visits=viticket_site_visit_routes_daily.visits+1`,
    [visitDate, input.channel, input.route],
  );
}

type VisitQueryResult<T> = { rows: T[] };
type VisitQuery = <T = Record<string, unknown>>(query: string, values?: unknown[]) => Promise<VisitQueryResult<T>>;

export async function getAdminSiteVisits(days: number, query: VisitQuery = pool.query.bind(pool)) {
  const summary = await query<{
    webVisits: number | string;
    mobileVisits: number | string;
  }>(
    `SELECT
       COALESCE(SUM(visits) FILTER(WHERE channel='web'),0)::integer AS "webVisits",
       COALESCE(SUM(visits) FILTER(WHERE channel='mobile'),0)::integer AS "mobileVisits"
     FROM viticket_site_visit_routes_daily
     WHERE visit_date >= ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))`,
    [days],
  );
  const daily = await query<{
    date: string;
    webVisits: number | string;
    mobileVisits: number | string;
    webUniqueVisitors: number | string;
    mobileUniqueVisitors: number | string;
  }>(
    `WITH days AS (
       SELECT generate_series(
         ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))::timestamp,
         (NOW() AT TIME ZONE 'Africa/Kampala')::date::timestamp,
         INTERVAL '1 day'
       )::date AS day
     ),
     page_totals AS (
       SELECT visit_date,
         COALESCE(SUM(visits) FILTER(WHERE channel='web'),0)::integer AS web_visits,
         COALESCE(SUM(visits) FILTER(WHERE channel='mobile'),0)::integer AS mobile_visits
       FROM viticket_site_visit_routes_daily
       WHERE visit_date >= ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))
       GROUP BY visit_date
     ),
     visitor_totals AS (
       SELECT visit_date,
         COUNT(*) FILTER(WHERE channel='web')::integer AS web_unique_visitors,
         COUNT(*) FILTER(WHERE channel='mobile')::integer AS mobile_unique_visitors
       FROM viticket_site_visit_visitors_daily
       WHERE visit_date >= ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))
       GROUP BY visit_date
     )
     SELECT to_char(days.day,'YYYY-MM-DD') AS date,
       COALESCE(page_totals.web_visits,0)::integer AS "webVisits",
       COALESCE(page_totals.mobile_visits,0)::integer AS "mobileVisits",
       COALESCE(visitor_totals.web_unique_visitors,0)::integer AS "webUniqueVisitors",
       COALESCE(visitor_totals.mobile_unique_visitors,0)::integer AS "mobileUniqueVisitors"
     FROM days
     LEFT JOIN page_totals ON page_totals.visit_date=days.day
     LEFT JOIN visitor_totals ON visitor_totals.visit_date=days.day
     ORDER BY days.day`,
    [days],
  );
  const topRoutes = await query<{ channel: SiteVisitChannel; route: SiteVisitRoute; visits: number | string }>(
    `SELECT channel,route,SUM(visits)::integer AS visits
     FROM viticket_site_visit_routes_daily
     WHERE visit_date >= ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))
     GROUP BY channel,route
     ORDER BY SUM(visits) DESC,channel ASC,route ASC
     LIMIT 12`,
    [days],
  );
  const uniqueVisitors = await query<{
    webUniqueVisitors: number | string;
    mobileUniqueVisitors: number | string;
  }>(
    `SELECT
       COUNT(DISTINCT visitor_hash) FILTER(WHERE channel='web')::integer AS "webUniqueVisitors",
       COUNT(DISTINCT visitor_hash) FILTER(WHERE channel='mobile')::integer AS "mobileUniqueVisitors"
     FROM viticket_site_visit_visitors_daily
     WHERE visit_date >= ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))`,
    [days],
  );

  const webVisits = Number(summary.rows[0]?.webVisits ?? 0);
  const mobileVisits = Number(summary.rows[0]?.mobileVisits ?? 0);
  const webUniqueVisitorsCount = Number(uniqueVisitors.rows[0]?.webUniqueVisitors ?? 0);
  const mobileUniqueVisitorsCount = Number(uniqueVisitors.rows[0]?.mobileUniqueVisitors ?? 0);
  return {
    days,
    summary: {
      totalVisits: webVisits + mobileVisits,
      uniqueVisitors: webUniqueVisitorsCount + mobileUniqueVisitorsCount,
      webVisits,
      mobileVisits,
      webUniqueVisitors: webUniqueVisitorsCount,
      mobileUniqueVisitors: mobileUniqueVisitorsCount,
    },
    daily: daily.rows.map((row) => ({
      date: row.date,
      webVisits: Number(row.webVisits),
      mobileVisits: Number(row.mobileVisits),
      webUniqueVisitors: Number(row.webUniqueVisitors),
      mobileUniqueVisitors: Number(row.mobileUniqueVisitors),
    })),
    topRoutes: topRoutes.rows.map((row) => ({ ...row, visits: Number(row.visits) })),
  };
}
