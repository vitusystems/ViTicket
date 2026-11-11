import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { complete, fail, orderView } from "./ticketing";
import type { ListOrdersResponse } from "@workspace/api-zod";

type Order = ReturnType<typeof ListOrdersResponse.parse>[number];
type Buyer = { name: string; email: string; phone: string };
type Attempt = { reference: string; state: string; createdAt: string; transactionId?: string };
type InternalOrder = Order & { marzpay?: Attempt };
type MarzResponse = {
  status?: string;
  data?: {
    account?: { status?: { mode?: string } };
    transaction?: { uuid?: string; reference?: string; status?: string };
    collection?: { mode?: string; amount?: { raw?: number | string; currency?: string } };
    metadata?: { sandbox_mode?: boolean };
  };
};

export function paymentConfig() {
  const configured = Boolean(process.env.MARZPAY_API_KEY && process.env.MARZPAY_API_SECRET);
  return {
    provider: "MarzPay", configured, mode: "sandbox" as const,
    message: configured
      ? "MarzPay sandbox credentials added. Live accounts are blocked. No real admission tickets are issued."
      : "Add MarzPay sandbox API credentials to test MTN and Airtel checkout. Real payments are disabled.",
  };
}
async function callMarzpay(path: string, body?: Record<string, unknown>): Promise<MarzResponse> {
  if (!paymentConfig().configured) fail(503, "MarzPay isn't connected yet. Add sandbox API credentials first.");
  const authorization = Buffer.from(`${process.env.MARZPAY_API_KEY}:${process.env.MARZPAY_API_SECRET}`).toString("base64");
  let response: Response;
  try {
    response = await fetch(`https://wallet.wearemarz.com/api/v1${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Basic ${authorization}`, Accept: "application/json", "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    fail(502, "MarzPay did not respond in time. Do not submit again until the attempt has been reviewed.");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) fail(502, "MarzPay rejected the API credentials or permissions. Check the sandbox account setup.");
    fail(502, "MarzPay could not process the request. Check the transaction in your MarzPay dashboard.");
  }
  try { return await response.json() as MarzResponse; }
  catch { fail(502, "MarzPay returned an unreadable response. Check the transaction before retrying."); }
}
function normalizePhone(phone: string) {
  let normalized = phone.replace(/[\s()-]/g, "");
  if (/^0[37]\d{8}$/.test(normalized)) normalized = `+256${normalized.slice(1)}`;
  else if (/^256[37]\d{8}$/.test(normalized)) normalized = `+${normalized}`;
  if (!/^\+256[37]\d{8}$/.test(normalized)) fail(400, "Enter a valid Ugandan mobile-money number, such as +2567XXXXXXXX.");
  return normalized;
}

/**
 * Sandbox-only integration. Never remove the account-mode preflight to make a
 * live account work: production requires shared inventory, authenticated roles,
 * asynchronous payment states, signed callbacks and reconciliation first.
 */
export async function sandboxCollection(owner: string, id: string, buyer: Buyer) {
  if (!paymentConfig().configured) fail(503, paymentConfig().message);
  const phone = normalizePhone(buyer.phone);
  // Read-only preflight happens BEFORE any collection. Fail closed when the
  // provider cannot positively confirm that this account is in sandbox mode.
  const balance = await callMarzpay("/balance");
  if (balance.status !== "success" || balance.data?.account?.status?.mode !== "sandbox") {
    fail(403, "Live MarzPay accounts are blocked in this demo. Use a sandbox account; no collection was sent.");
  }
  const client = await pool.connect();
  let order: InternalOrder;
  const reference = randomUUID();
  try {
    await client.query("BEGIN");
    const result = await client.query<{ id: string; data: InternalOrder; status: Order["status"]; expires_at: Date }>(
      "SELECT id,data,status,expires_at FROM viticket_orders WHERE id=$1 AND owner=$2 FOR UPDATE", [id, owner]);
    const row = result.rows[0];
    if (!row) fail(404, "Booking not found.");
    order = { ...row.data, ...orderView(row) };
    if (order.status === "confirmed") {
      await client.query("COMMIT");
      return order;
    }
    if (order.status !== "held") fail(409, "This hold is no longer active. Reserve tickets again.");
    if (order.marzpay) fail(409, "This booking already has a MarzPay attempt. Review its status rather than sending another request.");
    if (order.total < 500 || order.total > 10000000) fail(400, "MarzPay Uganda collections must be between UGX 500 and UGX 10,000,000.");
    order.marzpay = { reference, state: "started", createdAt: new Date().toISOString() };
    await client.query("UPDATE viticket_orders SET data=$1 WHERE id=$2 AND owner=$3", [JSON.stringify(order), id, owner]);
    await client.query("COMMIT");
  } catch (err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
  const response = await callMarzpay("/collect-money", {
    amount: order.total, country: "UG", currency: "UGX", method: "mobile_money",
    phone_number: phone, reference, description: `viticket sandbox booking ${order.id}`.slice(0, 255),
  });
  const data = response.data;
  const isSandbox = data?.transaction?.status === "sandbox" || data?.collection?.mode === "sandbox" || data?.metadata?.sandbox_mode === true;
  if (!["success", "sandbox"].includes(response.status ?? "") || !isSandbox ||
      data?.transaction?.reference !== reference ||
      Number(data?.collection?.amount?.raw) !== order.total ||
      data?.collection?.amount?.currency !== "UGX") {
    fail(502, "MarzPay did not return a matching verified sandbox result. No tickets were issued. Review the attempt in MarzPay.");
  }
  await pool.query(
    "UPDATE viticket_orders SET data=jsonb_set(data,'{marzpay}',$1::jsonb) WHERE id=$2 AND owner=$3",
    [JSON.stringify({ reference, state: "sandbox_complete", createdAt: order.marzpay?.createdAt, transactionId: data?.transaction?.uuid }), id, owner]);
  return complete(owner, id, { ...buyer, phone });
}
