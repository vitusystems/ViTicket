import { randomUUID } from "node:crypto";
import { sendNotification, setVapidDetails } from "web-push";
import { pool } from "@workspace/db";
import { logger } from "./logger";

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
let configured = false;
function enabled() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return false;
  if (!configured) {
    setVapidDetails(subject, publicKey, privateKey);
    configured = true;
  }
  return true;
}

export function pushPublicConfig() {
  return { enabled: enabled(), publicKey: process.env.VAPID_PUBLIC_KEY ?? "" };
}

export async function savePushSubscription(userId: string, subscription: Subscription) {
  await pool.query(
    "INSERT INTO viticket_push_subscriptions(id,user_id,endpoint,subscription) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,endpoint) DO UPDATE SET subscription=EXCLUDED.subscription",
    [randomUUID(), userId, subscription.endpoint, JSON.stringify(subscription)],
  );
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await pool.query("DELETE FROM viticket_push_subscriptions WHERE user_id=$1 AND endpoint=$2", [userId, endpoint]);
}

export async function sendPush(userId: string, payload: { title: string; body: string; url?: string }) {
  if (!enabled()) return;
  const result = await pool.query<{ id: string; endpoint: string; subscription: Subscription }>(
    "SELECT id,endpoint,subscription FROM viticket_push_subscriptions WHERE user_id=$1", [userId],
  );
  await Promise.all(result.rows.map(async row => {
    try {
      await sendNotification(row.subscription, JSON.stringify(payload), { TTL: 86400 });
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await pool.query("DELETE FROM viticket_push_subscriptions WHERE id=$1", [row.id]);
      } else {
        logger.warn({ statusCode, subscriptionId: row.id }, "Push notification delivery failed");
      }
    }
  }));
}
