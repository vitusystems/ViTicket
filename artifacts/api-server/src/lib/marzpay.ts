import { fail } from "./ticketing";

const MARZPAY_BASE = "https://wallet.wearemarz.com/api/v1";

export function paymentConfig() {
  return {
    provider: "MarzPay",
    configured: false,
    mode: "unavailable" as const,
    message: "Live MarzPay checkout is not available yet. No payment has been taken.",
  };
}

function credentials() {
  const key = process.env.MARZPAY_API_KEY;
  const secret = process.env.MARZPAY_API_SECRET;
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

async function liveCollectionsReady(provider: "mtn" | "airtel") {
  const authorization = credentials();
  const headers = { Authorization: authorization, "Content-Type": "application/json" };
  const [accountRes, servicesRes] = await Promise.all([
    fetch(`${MARZPAY_BASE}/account`, { headers, signal: AbortSignal.timeout(12_000) }),
    fetch(`${MARZPAY_BASE}/services?type=collection&provider=${provider}&status=active`, { headers, signal: AbortSignal.timeout(12_000) }),
  ]);
  if (!accountRes.ok || !servicesRes.ok) return false;
  const account = await accountRes.json() as MarzAccountResponse;
  const services = await servicesRes.json() as MarzServicesResponse;
  const state = account.data?.account?.status;
  const activeAccount = state?.mode === "live" && state.account_status === "active" && state.is_frozen === false;
  const activeService = (services.data?.services ?? []).some((entry) =>
    entry.service?.provider?.toLowerCase() === provider &&
    entry.service.mode === "live" &&
    entry.service.is_active === true &&
    entry.subscription?.status === "active",
  );
  return Boolean(activeAccount && activeService);
}

export async function assertOrganizerFeeCollectionReady(phone: string) {
  const provider = providerFromUgPhone(phone);
  if (!provider) fail(400, "Use an active Ugandan MTN or Airtel number for the application fee.");
  if (!(await liveCollectionsReady(provider))) {
    fail(503, "Live MarzPay collections are not enabled for this account and network yet. No payment was taken.");
  }
  return provider;
}

export async function createOrganizerFeeCollection({
  phone,
  reference,
  callbackUrl,
  provider: requestedProvider,
}: {
  phone: string;
  reference: string;
  callbackUrl: string;
  provider?: "mtn" | "airtel";
}) {
  const provider = requestedProvider ?? await assertOrganizerFeeCollectionReady(phone);
  const form = new FormData();
  form.set("amount", "50000");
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
