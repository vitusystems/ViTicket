import { fail } from "./ticketing";

const MARZPAY_BASE = "https://wallet.wearemarz.com/api/v1";

type PaymentConfig = {
  provider: string;
  configured: boolean;
  mode: "unavailable" | "live";
  message: string;
};
type ReadinessReason = "credentials_rejected" | "account_not_live" | "service_not_active" | "unavailable";
type CollectionReadiness = { ready: boolean; reason?: ReadinessReason };
let readinessCache: { until: number; result: PaymentConfig } | null = null;

export class MarzPayCollectionError extends Error {
  constructor(public uncertain: boolean, message: string) { super(message); }
}

function unavailable(message: string): PaymentConfig {
  return { provider: "MarzPay", configured: false, mode: "unavailable", message };
}

export async function paymentConfig(): Promise<PaymentConfig> {
  if (readinessCache && readinessCache.until > Date.now()) return readinessCache.result;
  if (!process.env.MARZPAY_API_KEY?.trim() || !process.env.MARZPAY_API_SECRET?.trim() || !process.env.MARZPAY_WEBHOOK_SECRET?.trim()) {
    const result = unavailable("MarzPay API credentials and a webhook signing secret are required.");
    readinessCache = { result, until: Date.now() + 30_000 };
    return result;
  }
  try {
    const [mtn, airtel] = await Promise.all([collectionReadiness("mtn"), collectionReadiness("airtel")]);
    const result: PaymentConfig = mtn.ready || airtel.ready
      ? { provider: "MarzPay", configured: true, mode: "live", message: "Live mobile money checkout is available for supported Uganda networks." }
      : unavailable(readinessMessage([mtn.reason, airtel.reason]));
    readinessCache = { result, until: Date.now() + 30_000 };
    return result;
  } catch {
    const result = unavailable("MarzPay availability could not be verified. Try again shortly.");
    readinessCache = { result, until: Date.now() + 10_000 };
    return result;
  }
}

function readinessMessage(reasons: Array<ReadinessReason | undefined>) {
  if (reasons.every(reason => reason === "credentials_rejected")) {
    return "MarzPay rejected the configured API credentials. Confirm they are for the live account.";
  }
  if (reasons.includes("account_not_live")) {
    return "The MarzPay account is not active in live mode. Activate live collections in MarzPay.";
  }
  if (reasons.includes("service_not_active")) {
    return "Enable an active MTN or Airtel collection service on the MarzPay live account.";
  }
  return "MarzPay availability could not be verified. Try again shortly.";
}

function credentials() {
  const key = process.env.MARZPAY_API_KEY?.trim();
  const secret = process.env.MARZPAY_API_SECRET?.trim();
  if (!key || !secret) fail(503, "Live MarzPay collections are not configured.");
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

type MarzServicesResponse = {
  data?: {
    services?: Array<{
      service?: { provider?: string; mode?: string; is_active?: boolean };
      subscription?: { status?: string };
    }>;
  };
};

type MarzAccountResponse = {
  data?: {
    account?: {
      status?: { mode?: string; account_status?: string; is_frozen?: boolean };
    };
  };
};

function providerFromUgPhone(phone: string): "mtn" | "airtel" | null {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (/^(76|77|78|31|39)/.test(local)) return "mtn";
  if (/^(70|71|72|73|74|75)/.test(local)) return "airtel";
  return null;
}

async function collectionReadiness(provider: "mtn" | "airtel"): Promise<CollectionReadiness> {
  const authorization = credentials();
  const headers = { Authorization: authorization, "Content-Type": "application/json" };
  let accountRes: Response;
  let servicesRes: Response;
  try {
    [accountRes, servicesRes] = await Promise.all([
      fetch(`${MARZPAY_BASE}/account`, { headers, signal: AbortSignal.timeout(12_000) }),
      fetch(`${MARZPAY_BASE}/services?type=collection&provider=${provider}&status=active`, { headers, signal: AbortSignal.timeout(12_000) }),
    ]);
  } catch {
    return { ready: false, reason: "unavailable" };
  }
  if (!accountRes.ok || !servicesRes.ok) {
    const rejected = [accountRes.status, servicesRes.status].some(code => [401, 403].includes(code));
    return { ready: false, reason: rejected ? "credentials_rejected" : "unavailable" };
  }
  const account = await accountRes.json() as MarzAccountResponse;
  const services = await servicesRes.json() as MarzServicesResponse;
  const state = account.data?.account?.status;
  const activeAccount = state?.mode?.toLowerCase() === "live" &&
    state.account_status?.toLowerCase() === "active" && state.is_frozen === false;
  if (!activeAccount) return { ready: false, reason: "account_not_live" };
  const activeService = (services.data?.services ?? []).some((entry) =>
    entry.service?.mode?.toLowerCase() === "live" &&
    entry.service.is_active === true &&
    entry.subscription?.status?.toLowerCase() === "active",
  );
  return activeService ? { ready: true } : { ready: false, reason: "service_not_active" };
}

async function liveCollectionsReady(provider: "mtn" | "airtel") {
  return (await collectionReadiness(provider)).ready;
}

export async function assertTicketCollectionReady(phone: string) {
  if (!process.env.MARZPAY_WEBHOOK_SECRET?.trim()) fail(503, "MarzPay webhook signing is not configured.");
  const provider = providerFromUgPhone(phone);
  if (!provider) fail(400, "Enter a valid Ugandan MTN or Airtel mobile money number.");
  if (!(await liveCollectionsReady(provider))) {
    fail(503, "Live MarzPay collections are not active for this phone network. No payment was started.");
  }
  return provider;
}

export async function assertOrganizerFeeCollectionReady(phone: string) {
  if (!process.env.MARZPAY_WEBHOOK_SECRET?.trim()) fail(503, "MarzPay webhook signing is not configured.");
  const provider = providerFromUgPhone(phone);
  if (!provider) fail(400, "Use an active Ugandan MTN or Airtel number for the organizer activation fee.");
  if (!(await liveCollectionsReady(provider))) {
    fail(503, "Live MarzPay collections are not enabled for this account and network yet. No payment was taken.");
  }
  return provider;
}

export async function createTicketCollection({
  amount,
  phone,
  reference,
  callbackUrl,
}: {
  amount: number;
  phone: string;
  reference: string;
  callbackUrl: string;
}) {
  if (!Number.isSafeInteger(amount) || amount < 500 || amount > 10_000_000) {
    fail(400, "MarzPay accepts ticket totals from UGX 500 to UGX 10,000,000.");
  }
  const form = new FormData();
  form.set("amount", String(amount));
  form.set("phone_number", phone);
  form.set("country", "UG");
  form.set("reference", reference);
  form.set("description", "viticket ticket booking");
  form.set("callback_url", callbackUrl);
  const response = await fetch(`${MARZPAY_BASE}/collect-money`, {
    method: "POST",
    headers: { Authorization: credentials() },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new MarzPayCollectionError(false, "MarzPay could not start the ticket payment. No payment was confirmed.");
  }
  const result = await response.json() as {
    status?: string;
    data?: {
      transaction?: { reference?: string; uuid?: string; status?: string };
      collection?: { mode?: string; provider?: string; amount?: { raw?: number; currency?: string } };
    };
  };
  const transaction = result.data?.transaction;
  const collection = result.data?.collection;
  if (result.status !== "success" || transaction?.reference !== reference ||
    !transaction.uuid || !["processing", "pending"].includes(transaction.status?.toLowerCase() ?? "") ||
    collection?.mode?.toLowerCase() !== "live" || Number(collection?.amount?.raw) !== amount ||
    collection?.amount?.currency !== "UGX") {
    throw new MarzPayCollectionError(true, "MarzPay returned an unverified payment response.");
  }
  return { transactionId: transaction.uuid, reference };
}

export type MarzPayCollectionResult = {
  event_type?: string;
  transaction?: {
    uuid?: string;
    reference?: string;
    status?: string;
    amount?: { raw?: number; currency?: string };
  };
  collection?: {
    mode?: string;
    provider_transaction_id?: string;
    amount?: { raw?: number; currency?: string };
  };
};

export async function getTicketCollectionStatus(reference: string): Promise<MarzPayCollectionResult | null> {
  const response = await fetch(`${MARZPAY_BASE}/transactions/${encodeURIComponent(reference)}`, {
    headers: { Authorization: credentials(), "Content-Type": "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return null;
  const data = await response.json() as MarzPayCollectionResult;
  return data;
}

export async function createOrganizerFeeCollection({
  amount,
  phone,
  reference,
  callbackUrl,
  provider: requestedProvider,
}: {
  amount: number;
  phone: string;
  reference: string;
  callbackUrl: string;
  provider?: "mtn" | "airtel";
}) {
  const provider = requestedProvider ?? await assertOrganizerFeeCollectionReady(phone);
  const form = new FormData();
  if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
    fail(400, "The organizer activation fee must be between UGX 1 and UGX 50,000.");
  }
  form.set("amount", String(amount));
  form.set("phone_number", phone);
  form.set("country", "UG");
  form.set("reference", reference);
  form.set("description", "viticket organizer registration");
  form.set("callback_url", callbackUrl);
  const response = await fetch(`${MARZPAY_BASE}/collect-money`, {
    method: "POST",
    headers: { Authorization: credentials() },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    fail(503, "MarzPay could not start the organizer fee payment. No payment was confirmed.");
  }
  const result = await response.json() as {
    status?: string;
    data?: {
      transaction?: { reference?: string; uuid?: string; status?: string };
      collection?: { mode?: string };
    };
  };
  const mode = result.data?.collection?.mode?.toLowerCase() ?? "";
  if (result.status !== "success" || mode === "sandbox" || result.data?.transaction?.reference !== reference) {
    fail(503, "MarzPay did not confirm a live payment request. No payment was taken.");
  }
  return {
    transactionId: result.data?.transaction?.uuid ?? null,
    reference,
  };
}
