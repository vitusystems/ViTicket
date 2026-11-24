import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import type { SiteVisitRoute } from "@workspace/api-client-react";

const STORAGE_KEY = "viticket:site-visitor-v1";
const VISITOR_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VISITOR_ID_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
let cachedVisitorId: string | null = null;
let visitorIdRequest: Promise<string | null> | null = null;

export function getMobileVisitorId() {
  if (cachedVisitorId) return Promise.resolve(cachedVisitorId);
  if (visitorIdRequest) return visitorIdRequest;
  visitorIdRequest = (async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { id?: unknown; createdAt?: unknown };
        if (
          typeof parsed.id === "string" &&
          VISITOR_ID_PATTERN.test(parsed.id) &&
          typeof parsed.createdAt === "number" &&
          Date.now() - parsed.createdAt < VISITOR_ID_MAX_AGE_MS
        ) {
          cachedVisitorId = parsed.id;
          return cachedVisitorId;
        }
      }
      const id = Crypto.randomUUID();
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ id, createdAt: Date.now() }));
      cachedVisitorId = id;
      return id;
    } catch {
      return null;
    } finally {
      visitorIdRequest = null;
    }
  })();
  return visitorIdRequest;
}

export function classifyMobileVisitPath(rawPath: string): SiteVisitRoute | null {
  const path = rawPath.split("?")[0].replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/index" || path === "/(tabs)" || path === "/(tabs)/index") return "discover";
  if (path === "/events") return "events";
  if (/^\/event\/[^/]+$/.test(path)) return "event_detail";
  if (path === "/travel") return "travel";
  if (path === "/saved" || path === "/(tabs)/saved") return "saved";
  if (path === "/tickets" || path === "/(tabs)/tickets") return "tickets";
  if (/^\/tickets\/[^/]+$/.test(path)) return "ticket_detail";
  if (path === "/account" || path === "/(tabs)/account") return "account";
  if (/^\/checkout\/[^/]+$/.test(path)) return "checkout";
  if (path === "/auth/sign-in") return "sign_in";
  if (path === "/auth/sign-up") return "sign_up";
  return null;
}
