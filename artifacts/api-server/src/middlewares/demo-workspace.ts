import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

const rates = new Map<string, { count: number; until: number }>();
export const demoWorkspace: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    const host = req.get("x-forwarded-host") ?? req.get("host");
    if (origin && new URL(origin).host !== host) {
      res.status(403).json({ error: "Cross-site requests are not allowed." });
      return;
    }
  }
  let owner = req.signedCookies?.viticket_demo;
  if (typeof owner !== "string" || !/^[0-9a-f-]{36}$/.test(owner)) {
    owner = randomUUID();
    res.cookie("viticket_demo", owner, {
      httpOnly: true, signed: true, sameSite: "lax", secure: req.secure,
      maxAge: 30 * 24 * 60 * 60 * 1000, path: "/api",
    });
  }
  res.locals.owner = owner;
  if (req.method !== "GET") {
    const key = req.ip ?? "unknown";
    const now = Date.now();
    if (rates.size > 10000) for (const [id, entry] of rates) if (entry.until < now) rates.delete(id);
    const rate = rates.get(key);
    if (!rate || rate.until < now) rates.set(key, { count: 1, until: now + 60000 });
    else if (++rate.count > 100) {
      res.status(429).json({ error: "Too many requests. Please wait a minute." }); return;
    }
  }
  next();
};
