import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type Request } from "express";
import { pool } from "@workspace/db";
import { recordTicketPaymentWebhook } from "../lib/ticket-payments";
import type { MarzPayCollectionResult } from "../lib/marzpay";

const router = Router();
type RawBodyRequest = Request & { rawBody?: string };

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

  const payload = req.body as {
    event_type?: string;
    transaction?: MarzPayCollectionResult["transaction"];
    collection?: MarzPayCollectionResult["collection"] & {
      provider_transaction_id?: string;
    };
  };
  const reference = payload.transaction?.reference;
  if (!reference || !/^collection\.(completed|failed|cancelled)$/.test(payload.event_type ?? "")) {
    res.status(400).json({ error: "Unsupported payment callback." });
    return;
  }
  const payment = await pool.query<{ id: string; application_id: string; status: string; amount: number }>(
    "SELECT id,application_id,status,amount FROM viticket_organizer_fee_payments WHERE reference=$1",
    [reference],
  );
  if (!payment.rows[0]) {
    const found = await recordTicketPaymentWebhook(reference, payload as MarzPayCollectionResult);
    if (!found) {
      res.status(404).json({ error: "Payment reference not found." });
      return;
    }
    res.sendStatus(200);
    return;
  }
  const completed = payload.event_type === "collection.completed" &&
    payload.transaction?.status === "completed" &&
    Number(payload.transaction.amount?.raw) === Number(payment.rows[0].amount) &&
    payload.transaction.amount?.currency === "UGX";
  if (payload.event_type === "collection.completed" && !completed) {
    res.status(400).json({ error: "Payment amount or currency did not match." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{ status: string; amount: number; fee_status: string; fee_amount: number }>(
      `SELECT p.status,p.amount,a.fee_status,a.fee_amount
       FROM viticket_organizer_fee_payments p
       JOIN viticket_organizer_applications a ON a.id=p.application_id
       WHERE p.id=$1 FOR UPDATE OF p,a`,
      [payment.rows[0].id],
    );
    if (locked.rows[0]?.status === "pending") {
      if (completed && (locked.rows[0].fee_status !== "pending" ||
        Number(locked.rows[0].amount) !== Number(locked.rows[0].fee_amount))) {
        req.log.error({ applicationId: payment.rows[0].application_id }, "Organizer fee payment amount no longer matches the application");
        await client.query("ROLLBACK");
        res.status(409).json({ error: "Payment no longer matches the organizer application." });
        return;
      }
      const paymentStatus = completed ? "paid" : "failed";
      await client.query(
        "UPDATE viticket_organizer_fee_payments SET status=$1,provider_transaction_id=$2 WHERE id=$3",
        [paymentStatus, payload.collection?.provider_transaction_id ?? null, payment.rows[0].id],
      );
      if (completed) {
        await client.query(
          `UPDATE viticket_organizer_applications
           SET fee_status='paid',status='pending_review',payment_reference=NULL,
               payment_transaction_id=$1,updated_at=NOW() WHERE id=$2`,
          [payload.collection?.provider_transaction_id ?? null, payment.rows[0].application_id],
        );
      } else {
        await client.query(
          `UPDATE viticket_organizer_applications
           SET payment_reference=NULL,payment_transaction_id=NULL,updated_at=NOW()
           WHERE id=$1 AND payment_reference=$2 AND fee_status<>'paid'`,
          [payment.rows[0].application_id, reference],
        );
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    req.log.error({ err: error }, "Could not update organizer fee payment");
    res.status(500).json({ error: "Payment callback could not be saved." });
    return;
  } finally {
    client.release();
  }
  res.sendStatus(200);
});

export default router;
