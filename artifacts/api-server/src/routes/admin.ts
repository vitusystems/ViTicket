import { Router, type IRouter } from "express";
import { clerkClient } from "@clerk/express";
import { pool } from "@workspace/db";
import {
  GetAdminSessionResponse, UnlockAdminDashboardBody, UnlockAdminDashboardResponse,
  GetAdminOverviewResponse, GetAdminSiteContentResponse, UpdateAdminSiteContentBody,
  UpdateAdminSiteContentResponse, ListAdminEventsResponse, UpdateAdminEventParams,
  UpdateAdminEventBody, UpdateAdminEventResponse, ListAdminOrganizerApplicationsResponse,
  GetAdminOrganizerDocumentParams, ReviewAdminOrganizerApplicationParams,
  ReviewAdminOrganizerApplicationBody, ReviewAdminOrganizerApplicationResponse,
} from "@workspace/api-zod";
import { accountContext } from "../middlewares/account";
import { clearAdminSessionCookie, checkDashboardPassword, hasAdminSession, isPlatformAdmin, requireUnlockedAdmin, setAdminSessionCookie } from "../lib/admin-auth";
import { decryptKyc } from "../lib/kyc";
import { privateFile, streamPrivateFile } from "../lib/objectStorage";
import { fail, getEvents } from "../lib/ticketing";
import { SITE_CONTENT_DEFAULTS } from "../lib/site-content";
import type { EventData } from "../lib/ticketing";
import { Readable } from "node:stream";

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

router.get("/admin/overview", async (_req, res): Promise<void> => {
  const [counts, sales] = await Promise.all([
    pool.query(
      `SELECT
        (SELECT COUNT(*)::integer FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner) AS "eventCount",
        (SELECT COUNT(*)::integer FROM viticket_events e JOIN viticket_accounts a ON a.id=e.owner WHERE COALESCE(e.data->>'visibility','published')='published') AS "publishedEventCount",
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
         AND NULLIF(o.data->'marzpay'->>'transactionId','') IS NOT NULL
         AND o.data->'marzpay'->>'state'='paid'`,
    ),
  ]);
  res.json(GetAdminOverviewResponse.parse({ ...counts.rows[0], ...sales.rows[0] }));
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
  }));
  res.json(ListAdminEventsResponse.parse(items));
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
    const nextData = { ...row.data, featured: input.featured, visibility: input.visibility };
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
  }));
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
  const paid = row.feeStatus === "paid";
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
    nin: paid ? kyc.nin : "Locked until fee payment",
    phonePrimary: paid ? kyc.phonePrimary : "Locked until fee payment",
    phoneSecondary: paid ? kyc.phoneSecondary : "Locked until fee payment",
    status: row.status,
    feeStatus: row.feeStatus,
    feeAmount: Number(row.feeAmount),
    adminNote: row.adminNote,
    submittedAt: new Date(row.submittedAt).toISOString(),
    documents: paid ? {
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
  if (app.feeStatus !== "paid" || !app.documents) fail(403, "Documents are locked until the organizer fee is verified.");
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
    if (input.status === "approved" && row.fee_status !== "paid") {
      fail(409, "The UGX 50,000 organizer activation fee must be verified before approval.");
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
