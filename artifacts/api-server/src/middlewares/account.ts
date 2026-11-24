import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { pool } from "@workspace/db";
import { getClerkProxyHost } from "./clerkProxyMiddleware";

const rates = new Map<string, { count: number; until: number }>();
export const accountContext: RequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    if (origin) {
      let host: string;
      try { host = new URL(origin).host; } catch { res.status(403).json({ error: "Invalid origin." }); return; }
      if (host !== getClerkProxyHost(req)) {
        res.status(403).json({ error: "Cross-site requests are not allowed." }); return;
      }
    }
  }
  const owner = getAuth(req).userId;
  res.locals.owner = owner;
  if (owner) {
    await pool.query("INSERT INTO viticket_accounts(id) VALUES($1) ON CONFLICT DO NOTHING", [owner]);
    const result = await pool.query("SELECT role FROM viticket_accounts WHERE id=$1", [owner]);
    res.locals.role = result.rows[0].role;
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const key = owner ?? req.ip ?? "unknown";
    const now = Date.now();
    if (rates.size > 10000) for (const [id, entry] of rates) if (entry.until < now) rates.delete(id);
    const rate = rates.get(key);
    if (!rate || rate.until < now) rates.set(key, { count: 1, until: now + 60000 });
    else if (++rate.count > 100) { res.status(429).json({ error: "Too many requests. Please wait a minute." }); return; }
  }
  const publicRead = req.method === "GET" && (
    req.path === "/events" || /^\/events\/[^/]+$/.test(req.path) ||
    req.path === "/discovery" || req.path === "/site-content" || req.path === "/payments/config" || req.path === "/travel" || req.path === "/notifications/push/config"
  );
  const publicPresenceHeartbeat = req.method === "POST" && req.path === "/presence/heartbeat";
  const publicVisitAnalytics = req.method === "POST" && req.path === "/analytics/visit";
  if (!owner && !publicRead && !publicPresenceHeartbeat && !publicVisitAnalytics) { res.status(401).json({ error: "Sign in to continue." }); return; }
  const organizerOnly = req.path.startsWith("/organizer") || (["POST", "PUT"].includes(req.method) && req.path.startsWith("/events"));
  if (organizerOnly && res.locals.role !== "organizer") {
    const eventId = typeof req.query.eventId === "string" ? req.query.eventId : "";
    const eventManagerGuestList = req.method === "GET" && req.path === "/organizer/attendees" && !!eventId &&
      !!(await pool.query("SELECT 1 FROM viticket_event_team WHERE user_id=$1 AND event_id=$2 AND role='event_manager'", [owner, eventId])).rowCount;
    const financeSummary = req.method === "GET" && req.path === "/organizer/summary" && !!eventId &&
      !!(await pool.query("SELECT 1 FROM viticket_event_team WHERE user_id=$1 AND event_id=$2 AND role='finance'", [owner, eventId])).rowCount;
    if (!eventManagerGuestList && !financeSummary) { res.status(403).json({ error: "An organizer account is required." }); return; }
  }
  next();
};
