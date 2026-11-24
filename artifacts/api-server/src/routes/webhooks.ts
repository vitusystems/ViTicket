import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type Request } from "express";
import { pool } from "@workspace/db";
import { recordTicketPaymentWebhook } from "../lib/ticket-payments";
import type { MarzPayCollectionResult } from "../lib/marzpay";
import {
  getNylonTransaction,
  normalizeNylonWebhook,
  updateFromNylonTransaction,
  verifyNylonPayWebhook,
  type NylonPaymentUpdate,
} from "../lib/nylonpay";
import { recordOrganizerFeePaymentUpdate } from "../lib/organizer-fee-payments";
import { recordOrganizerPayoutUpdate } from "../lib/organizer-payouts";
import { recordTicketRefundPayoutUpdate } from "../lib/ticket-refund-payouts";

const router = Router();
type RawBodyRequest = Request & { rawBody?: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

router.post("/webhooks/nylonpay", async (req, res): Promise<void> => {
  const rawBody = (req as RawBodyRequest).rawBody;
  const signature = req.get("x-nylon-signature") ?? "";
  if (!rawBody || !verifyNylonPayWebhook(rawBody, signature)) {
    res.status(401).json({ error: "Invalid payment callback." });
    return;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody);
  } catch {
    res.status(400).json({ error: "Malformed payment callback." });
    return;
  }
  if (!isObject(decoded) || !isObject(decoded.payload)) {
    res.status(400).json({ error: "Malformed payment callback." });
    return;
  }
  const allowedEvents = new Set([
    "transaction.successful",
    "transaction.failed",
    "transaction.processing",
    "transaction.cancelled",
  ]);
  const data = decoded.payload;
  if (typeof decoded.event !== "string" || !allowedEvents.has(decoded.event) ||
      typeof data.reference !== "string" || typeof data.status !== "string") {
    res.status(400).json({ error: "Unsupported payment callback." });
    return;
  }

  let update = normalizeNylonWebhook(decoded as Parameters<typeof normalizeNylonWebhook>[0]);
  if (update.type !== "payout" && update.type !== "collection" && update.type !== "charge") {
    res.sendStatus(200);
    return;
  }
  const terminal = ["transaction.successful", "transaction.failed", "transaction.cancelled"].includes(update.event);
  if (terminal && (!update.transactionId || update.amount === null || update.currency === null || update.mode === null)) {
    const transaction = await getNylonTransaction(update.reference);
    if (!transaction) {
      res.status(503).json({ error: "Payment details are not available yet." });
      return;
    }
    update = updateFromNylonTransaction(transaction);
  }
  if (update.type === "payout") {
    const refund = await pool.query(
      "SELECT 1 FROM viticket_ticket_refund_payouts WHERE reference=$1",
      [update.reference],
    );
    if (refund.rowCount) {
      await recordTicketRefundPayoutUpdate(update);
      res.sendStatus(200);
      return;
    }
    const payout = await pool.query(
      "SELECT 1 FROM viticket_payout_requests WHERE reference=$1",
      [update.reference],
    );
    if (payout.rowCount) await recordOrganizerPayoutUpdate(update);
    res.sendStatus(200);
    return;
  }

  const organizerPayment = await pool.query(
    "SELECT 1 FROM viticket_organizer_fee_payments WHERE reference=$1",
    [update.reference],
  );
  if (organizerPayment.rowCount) {
    await recordOrganizerFeePaymentUpdate(update);
  } else {
    await recordTicketPaymentWebhook(update.reference, update);
  }
  res.sendStatus(200);
});

function normalizeLegacyMarzPay(result: MarzPayCollectionResult, reference: string): NylonPaymentUpdate | null {
  const event = result.event_type?.toLowerCase();
  const transaction = result.transaction;
  const eventType: NylonPaymentUpdate["event"] | null = event === "collection.completed"
    ? "transaction.successful"
    : event === "collection.failed"
      ? "transaction.failed"
      : event === "collection.cancelled"
        ? "transaction.cancelled"
        : null;
  if (!transaction || transaction.reference !== reference || !eventType) return null;
  return {
    provider: "marzpay",
    event: eventType,
    reference,
    transactionId: result.collection?.provider_transaction_id ?? transaction.uuid ?? "",
    amount: transaction.amount?.raw === undefined ? null : Number(transaction.amount.raw),
    currency: transaction.amount?.currency ?? null,
    status: eventType === "transaction.successful" ? "successful" : eventType === "transaction.failed" ? "failed" : "cancelled",
    type: "collection",
    mode: result.collection?.mode?.toLowerCase() === "sandbox" ? "test" : "live",
    failureReason: undefined,
  };
}

router.post("/webhooks/marzpay", async (req, res): Promise<void> => {
  const secret = process.env.MARZPAY_WEBHOOK_SECRET?.trim();
  const rawBody = (req as RawBodyRequest).rawBody;
  const timestamp = req.get("x-marzpay-timestamp") ?? "";
  const signatureHeader = req.get("x-marzpay-signature") ?? "";
  const match = signatureHeader.match(/(?:^|,)v1=([a-f0-9]{64})(?:,|$)/i);
  const signedTimestamp = signatureHeader.match(/(?:^|,)t=(\d+)(?:,|$)/i)?.[1];
  const seconds = Number(timestamp);
  if (!secret || !rawBody || !match || signedTimestamp !== timestamp ||
    !Number.isInteger(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) {
    res.status(401).json({ error: "Invalid payment callback." });
    return;
  }
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  const received = Buffer.from(match[1], "hex");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    res.status(401).json({ error: "Invalid payment callback." });
    return;
  }

  const payload = req.body as MarzPayCollectionResult;
  const reference = payload.transaction?.reference;
  const update = reference ? normalizeLegacyMarzPay(payload, reference) : null;
  if (!reference || !update) {
    res.status(400).json({ error: "Unsupported payment callback." });
    return;
  }
  const payment = await pool.query(
    "SELECT 1 FROM viticket_organizer_fee_payments WHERE reference=$1",
    [reference],
  );
  if (!payment.rowCount) {
    const found = await recordTicketPaymentWebhook(reference, update);
    if (!found) {
      res.status(404).json({ error: "Payment reference not found." });
      return;
    }
    res.sendStatus(200);
    return;
  }
  await recordOrganizerFeePaymentUpdate(update);
  res.sendStatus(200);
});

export default router;
