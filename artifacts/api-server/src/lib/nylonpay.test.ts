import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { normalizeNylonWebhook, verifyNylonPayWebhook } from "./nylonpay";

const signingSecret = "local-test-webhook-secret";
const timestamp = new Date().toISOString();
process.env.NYLONPAY_API_KEY = "npk_test_local";
process.env.NYLONPAY_API_SECRET = "local-test-api-secret";
process.env.NYLONPAY_WEBHOOK_SECRET = signingSecret;

const rawBody = JSON.stringify({
  delivery_id: "delivery-local-test",
  event: "transaction.successful",
  payload: {
    transactionId: "nylon-transaction-1",
    reference: "booking-reference-1",
    amount: "12500",
    currency: "UGX",
    status: "successful",
    previousStatus: "processing",
    type: "collection",
    mode: "test",
    failureReason: null,
  },
  timestamp,
});
const signature = createHmac("sha256", signingSecret).update(rawBody).digest("hex");
assert.equal(verifyNylonPayWebhook(rawBody, signature), true, "a signed, fresh raw body is accepted");
const alteredSignature = `${signature[0] === "0" ? "1" : "0"}${signature.slice(1)}`;
assert.equal(verifyNylonPayWebhook(rawBody, alteredSignature), false, "a modified signature is rejected");
assert.equal(verifyNylonPayWebhook(`${rawBody} `, signature), false, "body whitespace changes invalidate the signature");
const staleBody = JSON.stringify({
  ...JSON.parse(rawBody),
  timestamp: new Date(Date.now() - 10 * 60_000).toISOString(),
});
const staleSignature = createHmac("sha256", signingSecret).update(staleBody).digest("hex");
assert.equal(verifyNylonPayWebhook(staleBody, staleSignature), false, "old signed requests are rejected");

const update = normalizeNylonWebhook(JSON.parse(rawBody));
assert.equal(update.provider, "nylonpay");
assert.equal(update.reference, "booking-reference-1");
assert.equal(update.transactionId, "nylon-transaction-1");
assert.equal(update.amount, 12500);
assert.equal(update.currency, "UGX");
assert.equal(update.event, "transaction.successful");
assert.equal(update.mode, "test");

const payoutUpdate = normalizeNylonWebhook({
  delivery_id: "delivery-payout-test",
  event: "transaction.successful",
  payload: {
    transactionId: "nylon-payout-1",
    reference: "payout-reference-1",
    amount: "12000",
    currency: "UGX",
    status: "successful",
    previousStatus: "processing",
    type: "payout",
    method: "mobileMoney",
    mode: "live",
    failureReason: null,
    operatorTid: null,
  },
  timestamp,
});
assert.equal(payoutUpdate.type, "payout");
assert.equal(payoutUpdate.reference, "payout-reference-1");
assert.equal(payoutUpdate.transactionId, "nylon-payout-1");

process.stdout.write("PASS: Nylon Pay raw-body signatures, freshness, and collection/payout event normalization.\n");
