import { randomUUID } from "node:crypto";
import {
  createNylonPay,
  parseError,
  verifyWebhookSignature,
  type PaymentEvent,
  type PaymentInstance,
  type TransactionMode,
  type TransactionStatus,
  type TransactionType,
  type WebhookEventType,
  type WebhookPayload,
  type Transaction,
} from "@nile-squad/nylonpay-ts";
import { fail } from "./ticketing";

export type PaymentConfig = {
  provider: string;
  configured: boolean;
  mode: "unavailable" | "test" | "live";
  message: string;
};

export type NylonPaymentUpdate = {
  provider?: "nylonpay" | "marzpay";
  event: WebhookEventType;
  reference: string;
  transactionId: string;
  amount: number | null;
  currency: string | null;
  status: TransactionStatus;
  type: TransactionType | null;
  mode: TransactionMode | null;
  failureReason?: string | null;
};

type ReadinessCache = { until: number; result: PaymentConfig };
let readinessCache: ReadinessCache | null = null;

function unavailable(message: string): PaymentConfig {
  return { provider: "Mobile Money", configured: false, mode: "unavailable", message };
}

function apiKeyMode(apiKey: string): "test" | "live" {
  return apiKey.toLowerCase().includes("_test_") ? "test" : "live";
}

function credentials() {
  const apiKey = process.env.NYLONPAY_API_KEY?.trim();
  const apiSecret = process.env.NYLONPAY_API_SECRET?.trim();
  const webhookSecret = process.env.NYLONPAY_WEBHOOK_SECRET?.trim();
  if (!apiKey || !apiSecret || !webhookSecret) return null;
  return { apiKey, apiSecret, webhookSecret, mode: apiKeyMode(apiKey) };
}

export function nylonPayClient() {
  const config = credentials();
  if (!config) fail(503, "Mobile-money payments are not available right now.");
  if (process.env.NODE_ENV === "production" && config.mode !== "live") {
    fail(503, "Mobile-money payments are not available right now.");
  }
  if (process.env.NODE_ENV !== "production" && config.mode === "live") {
    fail(503, "Mobile-money payments are not available in this preview.");
  }
  return createNylonPay({
    apiKey: config.apiKey,
    apiSecret: config.apiSecret,
    maxPollIntervalMs: 5_000,
    onError: (error) => {
      // SDK errors are deliberately kept out of payment responses and logs.
      if (error.reason === "AUTH") {
        console.error("Nylon Pay rejected the configured server credentials.");
      }
    },
  });
}

export async function paymentConfig(): Promise<PaymentConfig> {
  if (readinessCache && readinessCache.until > Date.now()) return readinessCache.result;
  const config = credentials();
  if (!config) {
    const result = unavailable("Mobile-money checkout is temporarily unavailable. Please try again later.");
    readinessCache = { result, until: Date.now() + 10_000 };
    return result;
  }
  if (process.env.NODE_ENV === "production" && config.mode !== "live") {
    const result = unavailable("Mobile-money checkout is temporarily unavailable. Please try again later.");
    readinessCache = { result, until: Date.now() + 10_000 };
    return result;
  }
  if (process.env.NODE_ENV !== "production" && config.mode === "live") {
    const result = unavailable("Mobile-money checkout is unavailable in this preview. Please try again on the live site.");
    readinessCache = { result, until: Date.now() + 10_000 };
    return result;
  }

  try {
    const result = await createNylonPay({ apiKey: config.apiKey, apiSecret: config.apiSecret })
      .getStatus({ reference: randomUUID() });
    if (!result.isOk && parseError(result.error).reason !== "NOT_FOUND") {
      const reason = parseError(result.error).reason;
      const message = reason === "AUTH"
        ? "Mobile-money checkout is temporarily unavailable. Please try again later."
        : "Mobile-money checkout could not be reached. Try again shortly.";
      const unavailableResult = unavailable(message);
      readinessCache = { result: unavailableResult, until: Date.now() + 10_000 };
      return unavailableResult;
    }
    const ready: PaymentConfig = {
      provider: "Mobile Money",
      configured: true,
      mode: config.mode,
      message: config.mode === "test"
        ? "Mobile-money test mode is ready. Test payments do not move real money."
        : "Mobile-money checkout is ready.",
    };
    readinessCache = { result: ready, until: Date.now() + 30_000 };
    return ready;
  } catch {
    const result = unavailable("Mobile-money checkout could not be reached. Try again shortly.");
    readinessCache = { result, until: Date.now() + 10_000 };
    return result;
  }
}

async function assertCollectionReady(phone: string) {
  const normalized = phone.replace(/\D/g, "");
  const local = normalized.startsWith("256") ? normalized.slice(3) : normalized.startsWith("0") ? normalized.slice(1) : normalized;
  if (!/^[37]\d{8}$/.test(local)) fail(400, "Enter a valid Ugandan mobile-money number.");
  const readiness = await paymentConfig();
  if (!readiness.configured) fail(503, readiness.message);
}

export async function assertTicketCollectionReady(phone: string) {
  await assertCollectionReady(phone);
}

export async function assertOrganizerFeeCollectionReady(phone: string, amount: number) {
  if (!Number.isInteger(amount) || amount < 500 || amount > 50_000) {
    fail(400, "Organizer activation payments must be between UGX 500 and UGX 50,000.");
  }
  await assertCollectionReady(phone);
}

export async function createTicketCollection({
  amount,
  phone,
  reference,
  customerName,
}: {
  amount: number;
  phone: string;
  reference: string;
  customerName: string;
}): Promise<PaymentInstance> {
  if (!Number.isSafeInteger(amount) || amount < 500 || amount > 10_000_000) {
    fail(400, "Ticket payments must be between UGX 500 and UGX 10,000,000.");
  }
  return nylonPayClient().collectPayment({
    amount,
    currency: "UGX",
    customer: { name: customerName, phoneNumber: phone },
    description: "ViTicket ticket booking",
    reference,
    method: "mobileMoney",
    tags: ["viticket", "ticket"],
  });
}

export async function createOrganizerFeeCollection({
  amount,
  phone,
  reference,
  customerName,
}: {
  amount: number;
  phone: string;
  reference: string;
  customerName: string;
}): Promise<PaymentInstance> {
  if (!Number.isInteger(amount) || amount < 500 || amount > 50_000) {
    fail(400, "Organizer activation payments must be between UGX 500 and UGX 50,000.");
  }
  return nylonPayClient().collectPayment({
    amount,
    currency: "UGX",
    customer: { name: customerName, phoneNumber: phone },
    description: "ViTicket organizer activation fee",
    reference,
    method: "mobileMoney",
    tags: ["viticket", "organizer-activation"],
  });
}

export async function getNylonTransaction(reference: string): Promise<Transaction | null> {
  try {
    const result = await nylonPayClient().getTransaction({ reference });
    return result.isOk ? result.value : null;
  } catch {
    return null;
  }
}

export function normalizeNylonWebhook(payload: WebhookPayload): NylonPaymentUpdate {
  const transaction = payload.payload;
  const rawAmount: unknown = transaction.amount;
  const amount = rawAmount === null || rawAmount === undefined
    ? null
    : typeof rawAmount === "number" || typeof rawAmount === "string"
      ? Number(rawAmount)
      : null;
  return {
    provider: "nylonpay",
    event: payload.event,
    reference: typeof transaction.reference === "string" ? transaction.reference : "",
    transactionId: typeof transaction.transactionId === "string" ? transaction.transactionId : "",
    amount: amount !== null && Number.isFinite(amount) ? amount : null,
    currency: typeof transaction.currency === "string" ? transaction.currency : null,
    status: transaction.status,
    type: transaction.type ?? null,
    mode: transaction.mode ?? null,
    failureReason: transaction.failureReason,
  };
}

export function updateFromNylonTransaction(transaction: Transaction, event?: PaymentEvent): NylonPaymentUpdate {
  const status = transaction.status;
  const eventType: WebhookEventType = event === "failed" || status === "failed"
    ? "transaction.failed"
    : event === "cancelled" || status === "cancelled"
      ? "transaction.cancelled"
      : event === "processing" || ["pending", "processing", "on_hold"].includes(status)
        ? "transaction.processing"
        : "transaction.successful";
  return {
    provider: "nylonpay",
    event: eventType,
    reference: transaction.reference,
    transactionId: transaction.id,
    amount: transaction.amount,
    currency: transaction.currency,
    status,
    type: transaction.type,
    mode: transaction.mode,
    failureReason: transaction.failureReason,
  };
}

export function verifyNylonPayWebhook(rawBody: string, signature: string) {
  const webhookSecret = process.env.NYLONPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || !rawBody || !signature) return false;
  return verifyWebhookSignature({ payload: rawBody, signature, secret: webhookSecret });
}
