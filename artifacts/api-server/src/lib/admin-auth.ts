import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { clerkClient } from "@clerk/express";
import type { Request, RequestHandler } from "express";
import { fail } from "./ticketing";

const COOKIE_NAME = "viticket_admin";
const SESSION_SECONDS = 30 * 60;
const attempts = new Map<string, { count: number; resetAt: number }>();

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const allowlist = (process.env.VITICKET_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!allowlist.length) return false;
  const user = await clerkClient.users.getUser(userId);
  return user.emailAddresses.some((entry) =>
    entry.verification?.status === "verified" &&
    allowlist.includes(entry.emailAddress.trim().toLowerCase()),
  );
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) fail(503, "Admin access is not configured.");
  return secret;
}

function signature(payload: string) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function cookieValue(req: Request) {
  const cookieHeader = req.headers.cookie ?? "";
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return cookie?.slice(COOKIE_NAME.length + 1);
}

export function hasAdminSession(req: Request, userId: string): boolean {
  const raw = cookieValue(req);
  if (!raw) return false;
  const [encoded, suppliedSignature] = raw.split(".");
  if (!encoded || !suppliedSignature) return false;
  const expected = signature(encoded);
  const supplied = Buffer.from(suppliedSignature);
  const expectedBytes = Buffer.from(expected);
  if (supplied.length !== expectedBytes.length || !timingSafeEqual(supplied, expectedBytes)) return false;
  try {
    const payload = Buffer.from(encoded, "base64url").toString("utf8");
    const [sessionUser, expiresRaw] = payload.split("|");
    return sessionUser === userId && Number(expiresRaw) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function setAdminSessionCookie(res: Parameters<RequestHandler>[1], userId: string) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = Buffer.from(`${userId}|${expires}|${randomUUID()}`).toString("base64url");
  const token = `${payload}.${signature(payload)}`;
  const secure = process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=${token}; Path=/api/admin; Max-Age=${SESSION_SECONDS}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`);
}

export function clearAdminSessionCookie(res: Parameters<RequestHandler>[1]) {
  const secure = process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=; Path=/api/admin; Max-Age=0; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`);
}

export function checkDashboardPassword(userId: string, password: string): boolean {
  const configured = process.env.VITICKET_ADMIN_DASHBOARD_PASSWORD;
  if (!configured) fail(503, "The admin dashboard password has not been configured.");
  const now = Date.now();
  const entry = attempts.get(userId);
  if (entry && entry.resetAt > now && entry.count >= 5) fail(429, "Too many password attempts. Try again in 15 minutes.");
  if (!entry || entry.resetAt <= now) attempts.set(userId, { count: 0, resetAt: now + 15 * 60_000 });
  const expected = createHmac("sha256", sessionSecret()).update(configured).digest();
  const received = createHmac("sha256", sessionSecret()).update(password).digest();
  const valid = timingSafeEqual(expected, received);
  if (!valid) {
    const next = attempts.get(userId)!;
    next.count += 1;
    fail(401, "Incorrect admin password.");
  }
  attempts.delete(userId);
  return true;
}

export const requireUnlockedAdmin: RequestHandler = async (req, res, next) => {
  const userId = res.locals.owner as string | undefined;
  if (!userId || !(await isPlatformAdmin(userId))) {
    res.status(403).json({ error: "Platform admin access is required." });
    return;
  }
  if (!hasAdminSession(req, userId)) {
    res.status(423).json({ error: "Unlock the admin dashboard to continue." });
    return;
  }
  next();
};
