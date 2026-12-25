import { Router, type IRouter } from "express";
import { randomUUID } from "node:crypto";
import { clerkClient } from "@clerk/express";
import { pool } from "@workspace/db";
import {
  GetAdminSessionResponse, UnlockAdminDashboardBody, UnlockAdminDashboardResponse,
  GetAdminOverviewResponse, GetAdminPaymentsResponse, GetAdminPresenceResponse, GetAdminSiteContentResponse, UpdateAdminSiteContentBody,
  UpdateAdminSiteContentResponse, ListAdminEventsResponse, UpdateAdminEventParams, DeleteAdminEventParams,
  UpdateAdminEventBody, UpdateAdminEventResponse, UpdateAdminEventDetailsParams,
  UpdateAdminEventDetailsBody, UpdateAdminEventDetailsResponse, ListAdminOrganizerApplicationsResponse,
  ListAdminUsersQueryParams, ListAdminUsersResponse, AssignAdminOrganizerParams, AssignAdminOrganizerResponse,
  GetAdminPerformanceQueryParams, GetAdminPerformanceResponse,
  GetAdminVisitsQueryParams, GetAdminVisitsResponse,
  AdjustAdminOrganizerActivationFeeParams, AdjustAdminOrganizerActivationFeeBody, AdjustAdminOrganizerActivationFeeResponse,
  AdjustAdminOrganizerServiceFeeParams, AdjustAdminOrganizerServiceFeeBody, AdjustAdminOrganizerServiceFeeResponse,
  GetAdminOrganizerDocumentParams, ReviewAdminOrganizerApplicationParams,
  ReviewAdminOrganizerApplicationBody, ReviewAdminOrganizerApplicationResponse,
  ListAdminAccountDeletionRequestsResponse, CompleteAdminAccountDeletionRequestParams,
  CompleteAdminAccountDeletionRequestBody, CompleteAdminAccountDeletionRequestResponse,
} from "@workspace/api-zod";
import { accountContext } from "../middlewares/account";
import { clearAdminSessionCookie, checkDashboardPassword, hasAdminSession, isPlatformAdmin, requireUnlockedAdmin, setAdminSessionCookie } from "../lib/admin-auth";
import { decryptKyc } from "../lib/kyc";
import { privateFile, streamPrivateFile } from "../lib/objectStorage";
import { fail, getEvents, saveEvent } from "../lib/ticketing";
import { updateOrganizerServiceFee } from "../lib/organizer-service-fees";
import { assignOrganizerAccess } from "../lib/admin-organizers";
import { SITE_CONTENT_DEFAULTS } from "../lib/site-content";
import type { EventData } from "../lib/ticketing";
import { Readable } from "node:stream";
import { getLivePresenceCounts, PRESENCE_TTL_SECONDS } from "../lib/presence";
import { getAdminSiteVisits } from "../lib/site-visits";
import { getAccountDeletionRequestById, listAccountDeletionRequests } from "../lib/account-deletion-requests";
import { deleteAccountAndData } from "../lib/account-deletion";
import { decryptSecureData } from "../lib/secure-data";

const router: IRouter = Router();
router.use(accountContext);

router.get("/admin/session", async (req, res): Promise<void> => {
  const owner = res.locals.owner as string;
  const isAdmin = await isPlatformAdmin(owner).catch(() => false);
  res.json(GetAdminSessionResponse.parse({ isAdmin, unlocked: isAdmin && hasAdminSession(req, owner) }));
});

router.post("/admin/unlock", async (req, res): Promise<void> => {
  const owner = res.locals.owner as string;
  if (!(await isPlatformAdmin(owner))) fail(403, "Platform admin access is required.");
  const input = UnlockAdminDashboardBody.parse(req.body);
  checkDashboardPassword(owner, input.password);
  setAdminSessionCookie(res, owner);
  res.json(UnlockAdminDashboardResponse.parse({ isAdmin: true, unlocked: true }));
});

router.post("/admin/lock", async (_req, res): Promise<void> => {
  const owner = res.locals.owner as string;
  if (!(await isPlatformAdmin(owner))) fail(403, "Platform admin access is required.");
  clearAdminSessionCookie(res);
  res.sendStatus(204);
});

router.use(requireUnlockedAdmin);

router.get("/admin/presence", async (_req, res): Promise<void> => {
  res.json(GetAdminPresenceResponse.parse({
    ...await getLivePresenceCounts(),
    observedAt: new Date().toISOString(),
    expiresInSeconds: PRESENCE_TTL_SECONDS,
  }));
});

router.get("/admin/overview", async (_req, res): Promise<void> => {
  const [counts, sales] = await Promise.all([
    pool.query(
      `SELECT
        (SELECT COUNT(*)::integer FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner WHERE COALESCE(e.data->>'archived','false') <> 'true') AS "eventCount",
        (SELECT COUNT(*)::integer FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner WHERE COALESCE(e.data->>'archived','false') <> 'true' AND COALESCE(e.data->>'visibility','published')='published') AS "publishedEventCount",
        (SELECT COUNT(*)::integer FROM viticket_accounts WHERE role='organizer') AS "organizerCount",
        (SELECT COUNT(*)::integer FROM viticket_organizer_applications WHERE status IN ('pending_payment','pending_review')) AS "pendingApplicationCount"`,
    ),
    pool.query(
      `SELECT
        COALESCE(SUM((o.data->>'quantity')::integer),0)::integer AS "paidTicketCount",
        COALESCE(SUM(GREATEST((o.data->>'subtotal')::integer-COALESCE((o.data->>'discount')::integer,0),0)),0)::integer AS "ticketRevenue",
        COALESCE(SUM((o.data->>'fee')::integer),0)::integer AS "serviceFees"
       FROM viticket_orders o
       JOIN viticket_accounts a ON a.id=o.owner
       JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL
       WHERE o.status IN ('confirmed','refund_requested')
         AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL
         AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid'`,
    ),
  ]);
  res.json(GetAdminOverviewResponse.parse({ ...counts.rows[0], ...sales.rows[0] }));
});

router.get("/admin/payments", async (_req, res): Promise<void> => {
  const paymentRows = `
    SELECT p.id,p.reference,p.provider_transaction_id AS "transactionId",
      'ticket'::text AS source,
      COALESCE(NULLIF(o.data->>'eventTitle',''),NULLIF(e.data->>'title',''),'Ticket purchase') AS title,
      o.owner AS "accountId",p.refund_phone_ciphertext AS "phoneCiphertext",
      COALESCE(p.failure_reason,CASE WHEN p.status IN ('failed','cancelled') THEN p.message END) AS "failureReason",
      p.amount,p.currency,
      CASE WHEN p.status='paid' THEN 'paid'
        WHEN p.status IN ('initiating','processing','pending') THEN 'pending'
        ELSE 'failed' END AS status,
      p.created_at AS "createdAt",p.updated_at AS "updatedAt"
    FROM viticket_ticket_payments p
    JOIN viticket_orders o ON o.id=p.order_id
    JOIN viticket_events e ON e.id=o.event_id
    UNION ALL
    SELECT p.id,p.reference,p.provider_transaction_id AS "transactionId",
      'organizer_activation'::text AS source,'Organizer activation fee'::text AS title,
      a.owner AS "accountId",p.phone_ciphertext AS "phoneCiphertext",
      COALESCE(p.failure_reason,
        CASE WHEN p.status='cancelled' THEN 'The mobile-money payment was cancelled.'
             WHEN p.status='failed' THEN 'The payment failed; no further reason was recorded.' END
      ) AS "failureReason",p.amount,'UGX'::text AS currency,
      CASE WHEN p.status='paid' THEN 'paid'
        WHEN p.status IN ('initiating','processing','pending') THEN 'pending'
        ELSE 'failed' END AS status,
      p.created_at AS "createdAt",p.created_at AS "updatedAt"
    FROM viticket_organizer_fee_payments p
    JOIN viticket_organizer_applications a ON a.id=p.application_id
  `;
  const [summary, latest] = await Promise.all([
    pool.query<{ paidAmount: string; successfulCount: number; pendingCount: number; failedCount: number }>(
      `WITH payments AS (${paymentRows})
       SELECT
         COALESCE(SUM(amount) FILTER (WHERE status='paid'),0)::text AS "paidAmount",
         COUNT(*) FILTER (WHERE status='paid')::integer AS "successfulCount",
         COUNT(*) FILTER (WHERE status='pending')::integer AS "pendingCount",
         COUNT(*) FILTER (WHERE status='failed')::integer AS "failedCount"
       FROM payments`,
    ),
    pool.query<{
      id: string; reference: string; transactionId: string | null; source: string;
      title: string; accountId: string; phoneCiphertext: string | null; failureReason: string | null;
      amount: number; currency: string;
      status: string; createdAt: Date; updatedAt: Date;
    }>(
      `WITH payments AS (${paymentRows})
       SELECT * FROM payments ORDER BY "createdAt" DESC LIMIT 100`,
    ),
  ]);
  const metrics = summary.rows[0]!;
  const accountIds = [...new Set(latest.rows.map((payment) => payment.accountId))];
  const clerkUsers = accountIds.length
    ? await clerkClient.users.getUserList({ userId: accountIds, limit: accountIds.length })
    : { data: [] };
  const namesById = new Map(clerkUsers.data.map((user) => [
    user.id,
    user.fullName?.trim() || user.username?.trim() ||
      user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId)?.emailAddress?.split("@")[0] ||
      "Unnamed user",
  ]));
  res.json(GetAdminPaymentsResponse.parse({
    paidAmount: Number(metrics.paidAmount),
    successfulCount: metrics.successfulCount,
    pendingCount: metrics.pendingCount,
    failedCount: metrics.failedCount,
    payments: latest.rows.map((payment) => ({
      id: payment.id,
      reference: payment.reference,
      transactionId: payment.transactionId,
      source: payment.source,
      title: payment.title,
      accountId: payment.accountId,
      userName: namesById.get(payment.accountId) ?? "Name unavailable",
      phoneNumber: (() => {
        if (!payment.phoneCiphertext) return null;
        try {
          return decryptSecureData<{ phone: string }>(payment.phoneCiphertext).phone ?? null;
        } catch {
          return null;
        }
      })(),
      failureReason: payment.failureReason,
      amount: Number(payment.amount),
      currency: payment.currency,
      status: payment.status,
      createdAt: new Date(payment.createdAt).toISOString(),
      updatedAt: new Date(payment.updatedAt).toISOString(),
    })),
  }));
});

router.get("/admin/users", async (req, res): Promise<void> => {
  const { q, limit, offset } = ListAdminUsersQueryParams.parse(req.query);
  const result = await clerkClient.users.getUserList({
    limit,
    offset,
    ...(q ? { query: q } : {}),
  });
  const ids = result.data.map((user) => user.id);
  const accounts = ids.length
    ? await pool.query<{
      id: string; role: string; paidTickets: number; paidOrders: number;
      organizerApplicationId: string | null; organizerStatus: string | null;
      organizerFeeStatus: string | null; organizerFeeAmount: number | null; hasActiveFeePayment: boolean;
      serviceFeeBasisPoints: number;
    }>(
      `SELECT a.id,a.role,a.service_fee_basis_points AS "serviceFeeBasisPoints",
        COALESCE(paid.paid_tickets,0)::integer AS "paidTickets",
        COALESCE(paid.paid_orders,0)::integer AS "paidOrders",
        app.id AS "organizerApplicationId",
        app.status AS "organizerStatus",
        app.fee_status AS "organizerFeeStatus",
        app.fee_amount AS "organizerFeeAmount",
        (app.payment_reference IS NOT NULL) AS "hasActiveFeePayment"
       FROM viticket_accounts a
       LEFT JOIN viticket_organizer_applications app ON app.owner=a.id
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::integer AS paid_orders,
           COALESCE(SUM(GREATEST(COALESCE((o.data->>'quantity')::integer,0),0)),0)::integer AS paid_tickets
         FROM viticket_orders o
         JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL
         WHERE o.owner=a.id
           AND o.status IN ('confirmed','refund_requested')
           AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL
           AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid'
       ) paid ON true
       WHERE a.id=ANY($1::text[])`,
      [ids],
    )
    : { rows: [] as {
      id: string; role: string; paidTickets: number; paidOrders: number;
      organizerApplicationId: string | null; organizerStatus: string | null;
      organizerFeeStatus: string | null; organizerFeeAmount: number | null; hasActiveFeePayment: boolean;
      serviceFeeBasisPoints: number;
    }[] };
  const accountById = new Map(accounts.rows.map((account) => [account.id, account]));
  const applicationIds = accounts.rows.flatMap((account) => account.organizerApplicationId ? [account.organizerApplicationId] : []);
  const feeAdjustments = applicationIds.length
    ? await pool.query<{
      applicationId: string; id: string; previousAmount: number; newAmount: number; adjustedBy: string; adjustedAt: Date;
    }>(
      `WITH ranked AS (
         SELECT application_id AS "applicationId",id,previous_amount AS "previousAmount",
           new_amount AS "newAmount",adjusted_by AS "adjustedBy",created_at AS "adjustedAt",
           ROW_NUMBER() OVER (PARTITION BY application_id ORDER BY created_at DESC) AS row_number
         FROM viticket_organizer_fee_adjustments
         WHERE application_id=ANY($1::text[])
       )
       SELECT "applicationId",id,"previousAmount","newAmount","adjustedBy","adjustedAt"
       FROM ranked WHERE row_number<=10
       ORDER BY "applicationId","adjustedAt" DESC`,
      [applicationIds],
    )
    : { rows: [] as {
      applicationId: string; id: string; previousAmount: number; newAmount: number; adjustedBy: string; adjustedAt: Date;
    }[] };
  const adjustmentsByApplication = new Map<string, typeof feeAdjustments.rows>();
  for (const adjustment of feeAdjustments.rows) {
    const history = adjustmentsByApplication.get(adjustment.applicationId) ?? [];
    history.push(adjustment);
    adjustmentsByApplication.set(adjustment.applicationId, history);
  }
  const organizerIds = accounts.rows.filter((account) => account.role === "organizer").map((account) => account.id);
  const serviceFeeAdjustments = organizerIds.length
    ? await pool.query<{
      userId: string; id: string; previousBasisPoints: number; newBasisPoints: number; adjustedBy: string; adjustedAt: Date;
    }>(
      `WITH ranked AS (
         SELECT user_id AS "userId",id,previous_basis_points AS "previousBasisPoints",
           new_basis_points AS "newBasisPoints",adjusted_by AS "adjustedBy",created_at AS "adjustedAt",
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS row_number
         FROM viticket_organizer_service_fee_adjustments
         WHERE user_id=ANY($1::text[])
       )
       SELECT "userId",id,"previousBasisPoints","newBasisPoints","adjustedBy","adjustedAt"
       FROM ranked WHERE row_number<=10
       ORDER BY "userId","adjustedAt" DESC`,
      [organizerIds],
    )
    : { rows: [] as {
      userId: string; id: string; previousBasisPoints: number; newBasisPoints: number; adjustedBy: string; adjustedAt: Date;
    }[] };
  const serviceFeeAdjustmentsByUser = new Map<string, typeof serviceFeeAdjustments.rows>();
  for (const adjustment of serviceFeeAdjustments.rows) {
    const history = serviceFeeAdjustmentsByUser.get(adjustment.userId) ?? [];
    history.push(adjustment);
    serviceFeeAdjustmentsByUser.set(adjustment.userId, history);
  }
  const users = result.data.map((user) => {
    const primaryEmail = user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId);
    const phone = user.phoneNumbers.find((entry) => entry.id === user.primaryPhoneNumberId) ?? user.phoneNumbers[0];
    const account = accountById.get(user.id);
    return {
      id: user.id,
      name: user.fullName?.trim() || user.username?.trim() || primaryEmail?.emailAddress?.split("@")[0] || "Unnamed user",
      email: primaryEmail?.emailAddress ?? null,
      phone: phone?.phoneNumber ?? null,
      role: account?.role ?? "buyer",
      createdAt: new Date(user.createdAt).toISOString(),
      lastActiveAt: user.lastActiveAt ? new Date(user.lastActiveAt).toISOString() : null,
      paidTickets: account?.paidTickets ?? 0,
      paidOrders: account?.paidOrders ?? 0,
      organizerFeeAmount: account?.organizerFeeAmount ?? null,
      hasActiveFeePayment: account?.hasActiveFeePayment ?? false,
      organizerStatus: account?.organizerStatus ?? null,
      organizerFeeStatus: account?.organizerFeeStatus ?? null,
      feeAdjustments: account?.organizerApplicationId
        ? (adjustmentsByApplication.get(account.organizerApplicationId) ?? []).map(({ applicationId: _applicationId, ...entry }) => entry)
        : [],
      serviceFeePercent: Number(account?.serviceFeeBasisPoints ?? 600) / 100,
      serviceFeeAdjustments: account?.role === "organizer"
        ? (serviceFeeAdjustmentsByUser.get(user.id) ?? []).map((entry) => ({
          id: entry.id,
          previousPercent: Number(entry.previousBasisPoints) / 100,
          newPercent: Number(entry.newBasisPoints) / 100,
          adjustedBy: entry.adjustedBy,
          adjustedAt: entry.adjustedAt,
        }))
        : [],
    };
  });
  res.json(ListAdminUsersResponse.parse({ users, total: result.totalCount }));
});

router.get("/admin/account-deletion-requests", async (_req, res): Promise<void> => {
  const rows = await listAccountDeletionRequests();
  const requests = await Promise.all(rows.map(async (row) => {
    let name: string | null = null;
    let email: string | null = null;
    if (row.status === "pending") {
      try {
        const user = await clerkClient.users.getUser(row.userId);
        const primaryEmail = user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId);
        name = user.fullName?.trim() || user.username?.trim() || null;
        email = primaryEmail?.emailAddress ?? null;
      } catch {
        // Keep the request visible by its account ID if the identity provider is unavailable.
      }
    }
    return {
      id: row.id,
      userId: row.userId,
      name,
      email,
      status: row.status,
      requestedAt: new Date(row.requestedAt).toISOString(),
      completedBy: row.completedBy,
      completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
    };
  }));
  res.json(ListAdminAccountDeletionRequestsResponse.parse(requests));
});

router.post("/admin/account-deletion-requests/:requestId/complete", async (req, res): Promise<void> => {
  const { requestId } = CompleteAdminAccountDeletionRequestParams.parse(req.params);
  const { confirmation } = CompleteAdminAccountDeletionRequestBody.parse(req.body);
  if (confirmation !== "DELETE") fail(400, "Type DELETE to permanently delete this account.");
  const request = await getAccountDeletionRequestById(requestId);
  if (!request) fail(404, "Account deletion request not found.");
  if (request.status !== "pending") fail(409, "This account deletion request is no longer pending.");

  const adminId = res.locals.owner as string;
  await deleteAccountAndData(
    request.userId,
    (userId) => clerkClient.users.deleteUser(userId),
    { requestId, completedBy: adminId },
  );
  const completed = await getAccountDeletionRequestById(requestId);
  if (!completed) fail(500, "The account was deleted, but its audit record could not be loaded.");
  if (request.userId === adminId) clearAdminSessionCookie(res);
  res.json(CompleteAdminAccountDeletionRequestResponse.parse({
    id: completed.id,
    userId: completed.userId,
    name: null,
    email: null,
    status: completed.status,
    requestedAt: new Date(completed.requestedAt).toISOString(),
    completedBy: completed.completedBy,
    completedAt: completed.completedAt ? new Date(completed.completedAt).toISOString() : null,
  }));
});

router.post("/admin/users/:userId/organizer", async (req, res): Promise<void> => {
  const { userId } = AssignAdminOrganizerParams.parse(req.params);
  try {
    await clerkClient.users.getUser(userId);
  } catch {
    fail(404, "The selected ViTicket account could not be found.");
  }
  const assignment = await assignOrganizerAccess(userId, res.locals.owner as string);
  res.json(AssignAdminOrganizerResponse.parse(assignment));
});

router.post("/admin/users/:userId/activation-fee", async (req, res): Promise<void> => {
  const { userId } = AdjustAdminOrganizerActivationFeeParams.parse(req.params);
  const { amount } = AdjustAdminOrganizerActivationFeeBody.parse(req.body);
  const adjustedBy = res.locals.owner as string;
  const client = await pool.connect();
  let adjustment: {
    applicationId: string; userId: string; previousAmount: number; feeAmount: number;
    status: string; feeStatus: string; adjustedBy: string; adjustedAt: Date;
  };
  try {
    await client.query("BEGIN");
    const result = await client.query<{
      id: string; status: string; feeStatus: string; feeAmount: number; paymentReference: string | null;
    }>(
      `SELECT id,status,fee_status AS "feeStatus",fee_amount AS "feeAmount",payment_reference AS "paymentReference"
       FROM viticket_organizer_applications WHERE owner=$1 FOR UPDATE`,
      [userId],
    );
    const application = result.rows[0];
    if (!application) fail(404, "This user has no organizer application.");
    if (application.status === "approved" || application.status === "rejected" ||
      application.feeStatus !== "pending" || application.paymentReference) {
      fail(409, "Only an unpaid organizer activation fee with no active payment can be reduced.");
    }
    const previousAmount = Number(application.feeAmount);
    if (!Number.isInteger(amount) || amount < 0 || amount >= previousAmount || amount > 50000 ||
      (amount > 0 && amount < 500)) {
      fail(400, "Enter UGX 0 to waive the fee, or a whole amount from UGX 500 up to the current fee.");
    }
    const feeStatus = amount === 0 ? "waived" : "pending";
    const status = amount === 0 ? "pending_review" : "pending_payment";
    const updated = await client.query(
      `UPDATE viticket_organizer_applications
       SET fee_amount=$1,fee_status=$2,status=$3,updated_at=NOW()
       WHERE id=$4
       RETURNING id,status,fee_status AS "feeStatus",fee_amount AS "feeAmount",updated_at AS "adjustedAt"`,
      [amount, feeStatus, status, application.id],
    );
    const saved = updated.rows[0];
    await client.query(
      `INSERT INTO viticket_organizer_fee_adjustments
       (id,application_id,previous_amount,new_amount,adjusted_by)
       VALUES($1,$2,$3,$4,$5)`,
      [randomUUID(), application.id, previousAmount, amount, adjustedBy],
    );
    await client.query("COMMIT");
    adjustment = {
      applicationId: application.id,
      userId,
      previousAmount,
      feeAmount: Number(saved.feeAmount),
      status: saved.status,
      feeStatus: saved.feeStatus,
      adjustedBy,
      adjustedAt: saved.adjustedAt,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  res.json(AdjustAdminOrganizerActivationFeeResponse.parse(adjustment));
});

router.post("/admin/users/:userId/service-fee", async (req, res): Promise<void> => {
  const { userId } = AdjustAdminOrganizerServiceFeeParams.parse(req.params);
  const { serviceFeePercent } = AdjustAdminOrganizerServiceFeeBody.parse(req.body);
  const adjustment = await updateOrganizerServiceFee(userId, serviceFeePercent, res.locals.owner as string);
  res.json(AdjustAdminOrganizerServiceFeeResponse.parse(adjustment));
});

router.get("/admin/performance", async (req, res): Promise<void> => {
  const { days } = GetAdminPerformanceQueryParams.parse(req.query);
  const paidOrderFilter = `
    o.status IN ('confirmed','refund_requested')
    AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL
    AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid'
    AND o.created_at >= NOW() - ($1::integer * INTERVAL '1 day')`;
  const [daily, events, categories] = await Promise.all([
    pool.query(
      `WITH paid AS (
         SELECT (o.created_at AT TIME ZONE 'Africa/Kampala')::date AS sale_date,
           GREATEST(COALESCE((o.data->>'quantity')::integer,0),0) AS quantity
         FROM viticket_orders o
         JOIN viticket_accounts a ON a.id=o.owner
         JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL
         WHERE ${paidOrderFilter}
       ),
       days AS (
         SELECT generate_series(
           ((NOW() AT TIME ZONE 'Africa/Kampala')::date - ($1::integer - 1))::timestamp,
           (NOW() AT TIME ZONE 'Africa/Kampala')::date::timestamp,
           INTERVAL '1 day'
         ) AS day
       )
       SELECT to_char(days.day::date,'YYYY-MM-DD') AS date,
         COALESCE(SUM(paid.quantity),0)::integer AS "paidTickets"
       FROM days
       LEFT JOIN paid ON paid.sale_date=days.day::date
       GROUP BY days.day::date
       ORDER BY days.day::date`,
      [days],
    ),
    pool.query(
      `SELECT e.id AS "eventId",
         COALESCE(NULLIF(e.data->>'title',''),'Untitled event') AS title,
         SUM(GREATEST(COALESCE((o.data->>'quantity')::integer,0),0))::integer AS "paidTickets"
       FROM viticket_orders o
       JOIN viticket_accounts a ON a.id=o.owner
       JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL
       WHERE ${paidOrderFilter}
       GROUP BY e.id,e.data->>'title'
       ORDER BY "paidTickets" DESC,title ASC
       LIMIT 8`,
      [days],
    ),
    pool.query(
      `SELECT COALESCE(NULLIF(e.data->>'category',''),'Other') AS category,
         SUM(GREATEST(COALESCE((o.data->>'quantity')::integer,0),0))::integer AS "paidTickets"
       FROM viticket_orders o
       JOIN viticket_accounts a ON a.id=o.owner
       JOIN viticket_events e ON e.id=o.event_id AND e.owner IS NOT NULL
       WHERE ${paidOrderFilter}
       GROUP BY COALESCE(NULLIF(e.data->>'category',''),'Other')
       ORDER BY "paidTickets" DESC,category ASC`,
      [days],
    ),
  ]);
  res.json(GetAdminPerformanceResponse.parse({
    daily: daily.rows,
    events: events.rows,
    categories: categories.rows,
  }));
});

router.get("/admin/visits", async (req, res): Promise<void> => {
  const { days } = GetAdminVisitsQueryParams.parse(req.query);
  const data = await getAdminSiteVisits(days);
  res.json(GetAdminVisitsResponse.parse(data));
});

router.get("/admin/site-content", async (_req, res): Promise<void> => {
  const result = await pool.query("SELECT data FROM viticket_site_content WHERE key='home'");
  res.json(GetAdminSiteContentResponse.parse(result.rows[0]?.data ?? SITE_CONTENT_DEFAULTS));
});

router.put("/admin/site-content", async (req, res): Promise<void> => {
  const input = UpdateAdminSiteContentBody.parse(req.body);
  const result = await pool.query(
    `INSERT INTO viticket_site_content(key,data,updated_by) VALUES('home',$1,$2)
     ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data,updated_by=EXCLUDED.updated_by,updated_at=NOW()
     RETURNING data`,
    [JSON.stringify(input), res.locals.owner],
  );
  res.json(UpdateAdminSiteContentResponse.parse(result.rows[0].data));
});

router.get("/admin/events", async (_req, res): Promise<void> => {
  const [events, owners] = await Promise.all([
    getEvents(null),
    pool.query<{ id: string; owner: string }>(
      "SELECT e.id,e.owner FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner ORDER BY e.created_at DESC",
    ),
  ]);
  const ownerById = new Map(owners.rows.map((row) => [row.id, row.owner]));
  const items = events.filter((event) => ownerById.has(event.id)).map((event) => ({
    ...event,
    ownerId: ownerById.get(event.id)!,
    visibility: (event as EventData).visibility ?? "published",
    archived: event.archived,
  }));
  res.json(ListAdminEventsResponse.parse(items));
});

router.put("/admin/events/:id", async (req, res): Promise<void> => {
  const { id } = UpdateAdminEventDetailsParams.parse(req.params);
  const input = UpdateAdminEventDetailsBody.parse(req.body);
  const owner = await pool.query<{ owner: string }>(
    "SELECT owner FROM viticket_events WHERE id=$1 AND owner IS NOT NULL",
    [id],
  );
  if (!owner.rows[0]) fail(404, "Event not found.");
  const event = await saveEvent(owner.rows[0].owner, { ...input, startsAt: input.startsAt.toISOString() }, id);
  res.json(UpdateAdminEventDetailsResponse.parse({
    ...event,
    ownerId: owner.rows[0].owner,
    visibility: event.visibility ?? "published",
    archived: event.archived,
  }));
});

router.patch("/admin/events/:id", async (req, res): Promise<void> => {
  const { id } = UpdateAdminEventParams.parse(req.params);
  const input = UpdateAdminEventBody.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [id]);
    const result = await client.query<{ owner: string; data: EventData }>(
      "SELECT owner,data FROM viticket_events WHERE id=$1 AND owner IS NOT NULL FOR UPDATE",
      [id],
    );
    const row = result.rows[0];
    if (!row) fail(404, "Event not found.");
    const nextData = {
      ...row.data,
      featured: input.featured,
      visibility: input.visibility,
      archived: input.archived ?? row.data.archived === true,
    };
    await client.query("UPDATE viticket_events SET data=$1 WHERE id=$2", [JSON.stringify(nextData), id]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  const event = (await getEvents(null)).find((item) => item.id === id);
  if (!event) fail(404, "Event not found.");
  res.json(UpdateAdminEventResponse.parse({
    ...event,
    ownerId: (await pool.query<{ owner: string }>("SELECT owner FROM viticket_events WHERE id=$1", [id])).rows[0].owner,
    visibility: (event as EventData).visibility ?? input.visibility,
    archived: event.archived,
  }));
});

router.delete("/admin/events/:id", async (req, res): Promise<void> => {
  const { id } = DeleteAdminEventParams.parse(req.params);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [id]);
    const result = await client.query<{ data: EventData }>(
      "SELECT data FROM viticket_events WHERE id=$1 AND owner IS NOT NULL FOR UPDATE",
      [id],
    );
    const row = result.rows[0];
    if (!row) fail(404, "Event not found.");
    if (!row.data.archived) {
      await client.query(
        "UPDATE viticket_events SET data=$1 WHERE id=$2",
        [JSON.stringify({ ...row.data, archived: true }), id],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  res.sendStatus(204);
});

async function adminApplication(id: string) {
  const result = await pool.query<{
    id: string; owner: string; status: string; feeStatus: string; feeAmount: number;
    adminNote: string | null; submittedAt: Date; data: { encryptedKyc?: string };
  }>(
    `SELECT id,owner,status,fee_status AS "feeStatus",fee_amount AS "feeAmount",
      admin_note AS "adminNote",created_at AS "submittedAt",data
     FROM viticket_organizer_applications WHERE id=$1`,
    [id],
  );
  const row = result.rows[0];
  if (!row) fail(404, "Organizer application not found.");
  const kyc = decryptKyc<{
    nin: string; phonePrimary: string; phoneSecondary: string;
    idFrontPath: string; idBackPath: string; organizerPhotoPath: string;
  }>(row.data.encryptedKyc ?? "");
  const feeCleared = row.feeStatus === "paid" || row.feeStatus === "waived";
  const user = await clerkClient.users.getUser(row.owner);
  const email = user.emailAddresses.find((entry) =>
    entry.id === user.primaryEmailAddressId && entry.verification?.status === "verified",
  )?.emailAddress;
  if (!email) fail(409, "The applicant no longer has a verified primary email.");
  return {
    id: row.id,
    ownerId: row.owner,
    applicantName: user.fullName?.trim() || user.username?.trim() || email.split("@")[0],
    email,
    nin: feeCleared ? kyc.nin : "Locked until fee payment",
    phonePrimary: feeCleared ? kyc.phonePrimary : "Locked until fee payment",
    phoneSecondary: feeCleared ? kyc.phoneSecondary : "Locked until fee payment",
    status: row.status,
    feeStatus: row.feeStatus,
    feeAmount: Number(row.feeAmount),
    adminNote: row.adminNote,
    submittedAt: new Date(row.submittedAt).toISOString(),
    documents: feeCleared ? {
      idFront: kyc.idFrontPath,
      idBack: kyc.idBackPath,
      organizerPhoto: kyc.organizerPhotoPath,
    } : null,
  };
}

router.get("/admin/organizer-applications", async (_req, res): Promise<void> => {
  const ids = await pool.query<{ id: string }>(
    "SELECT id FROM viticket_organizer_applications ORDER BY created_at DESC LIMIT 200",
  );
  const applications = await Promise.all(ids.rows.map((row) => adminApplication(row.id)));
  res.json(ListAdminOrganizerApplicationsResponse.parse(applications));
});

router.get("/admin/organizer-applications/:id/documents/:kind", async (req, res): Promise<void> => {
  const { id, kind } = GetAdminOrganizerDocumentParams.parse(req.params);
  const app = await adminApplication(id);
  if (!["paid", "waived"].includes(app.feeStatus) || !app.documents) fail(403, "Documents are locked until the organizer fee is verified or waived.");
  const objectPath = app.documents[kind];
  const file = await privateFile(objectPath);
  const { stream, contentType, size } = await streamPrivateFile(file);
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) fail(415, "This document is not an image.");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (size) res.setHeader("Content-Length", String(size));
  Readable.fromWeb(stream as ReadableStream<Uint8Array>).pipe(res);
});

router.post("/admin/organizer-applications/:id/review", async (req, res): Promise<void> => {
  const { id } = ReviewAdminOrganizerApplicationParams.parse(req.params);
  const input = ReviewAdminOrganizerApplicationBody.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const app = await client.query<{ owner: string; status: string; fee_status: string }>(
      "SELECT owner,status,fee_status FROM viticket_organizer_applications WHERE id=$1 FOR UPDATE",
      [id],
    );
    const row = app.rows[0];
    if (!row) fail(404, "Organizer application not found.");
    if (row.status === "approved") fail(409, "This organizer application is already approved.");
    if (input.status === "approved" && !["paid", "waived"].includes(row.fee_status)) {
      fail(409, "The organizer activation fee must be paid or waived before approval.");
    }
    await client.query(
      "UPDATE viticket_organizer_applications SET status=$1,admin_note=$2,updated_at=NOW() WHERE id=$3",
      [input.status, input.adminNote, id],
    );
    if (input.status === "approved") {
      await client.query("UPDATE viticket_accounts SET role='organizer' WHERE id=$1", [row.owner]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  res.json(ReviewAdminOrganizerApplicationResponse.parse(await adminApplication(id)));
});

export default router;
