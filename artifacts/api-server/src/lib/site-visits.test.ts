import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import {
  getAdminSiteVisits,
  getKampalaVisitDate,
  hashSiteVisitorId,
  insertSiteVisit,
  isAllowedSiteVisitRoute,
} from "./site-visits";

process.env.SESSION_SECRET = "local-site-visits-test-secret";
const visitors = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const client = await pool.connect();

try {
  await client.query("BEGIN");
  const before = await getAdminSiteVisits(7, client.query.bind(client));
  const visitDate = getKampalaVisitDate();
  const routeBefore = await client.query<{ visits: number | string }>(
    `SELECT visits FROM viticket_site_visit_routes_daily
     WHERE visit_date=$1 AND channel='web' AND route='home'`,
    [visitDate],
  );
  const routeVisitsBefore = Number(routeBefore.rows[0]?.visits ?? 0);

  await insertSiteVisit(client, { visitorId: visitors[0], channel: "web", route: "home" });
  await insertSiteVisit(client, { visitorId: visitors[0], channel: "web", route: "home" });
  await insertSiteVisit(client, { visitorId: visitors[1], channel: "web", route: "events" });
  await insertSiteVisit(client, { visitorId: visitors[0], channel: "mobile", route: "discover" });
  await insertSiteVisit(client, { visitorId: visitors[1], channel: "mobile", route: "tickets" });

  const after = await getAdminSiteVisits(7, client.query.bind(client));
  assert.equal(after.summary.totalVisits - before.summary.totalVisits, 5);
  assert.equal(after.summary.webVisits - before.summary.webVisits, 3);
  assert.equal(after.summary.mobileVisits - before.summary.mobileVisits, 2);
  assert.equal(after.summary.webUniqueVisitors - before.summary.webUniqueVisitors, 2);
  assert.equal(after.summary.mobileUniqueVisitors - before.summary.mobileUniqueVisitors, 2);
  assert.equal(after.summary.uniqueVisitors - before.summary.uniqueVisitors, 4);
  assert.equal(after.daily.length, 7);
  const afterToday = after.daily.at(-1);
  const beforeToday = before.daily.at(-1);
  assert.ok(afterToday);
  assert.equal(afterToday.date, visitDate);
  assert.equal(afterToday.webVisits - (beforeToday?.webVisits ?? 0), 3);
  assert.equal(afterToday.mobileVisits - (beforeToday?.mobileVisits ?? 0), 2);

  const routeAfter = await client.query<{ visits: number | string }>(
    `SELECT visits FROM viticket_site_visit_routes_daily
     WHERE visit_date=$1 AND channel='web' AND route='home'`,
    [visitDate],
  );
  assert.equal(Number(routeAfter.rows[0]?.visits) - routeVisitsBefore, 2);
  assert.notEqual(hashSiteVisitorId(visitors[0], "web"), visitors[0]);
  assert.notEqual(hashSiteVisitorId(visitors[0], "web"), hashSiteVisitorId(visitors[0], "mobile"));
  assert.equal(isAllowedSiteVisitRoute("web", "checkout"), false);
  assert.equal(isAllowedSiteVisitRoute("mobile", "checkout"), true);

  await client.query("ROLLBACK");
  process.stdout.write("PASS: web and mobile visits, daily uniques, route aggregates, and channel isolation work without storing raw visitor IDs.\n");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
