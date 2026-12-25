import { Router } from "express";
import { clerkClient } from "@clerk/express";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import {
  GetAccountResponse, ListGateAssignmentsResponse, AssignGateBody, AssignGateResponse,
  RevokeGateParams, ListEventTeamResponse, AssignEventTeamBody, AssignEventTeamResponse,
  RemoveEventTeamParams, CreateOrganizerApplicationUploadBody,
  CreateOrganizerApplicationUploadResponse, SubmitOrganizerApplicationBody,
  SubmitOrganizerApplicationResponse, RequestAccountDeletionBody, RequestAccountDeletionResponse,
  UpdateOrganizerProfileBody, UpdateOrganizerProfileResponse,
} from "@workspace/api-zod";
import { fail } from "../lib/ticketing";
import { isPlatformAdmin } from "../lib/admin-auth";
import { deleteAccountAndData } from "../lib/account-deletion";
import { createAccountDeletionRequest, getAccountDeletionRequest } from "../lib/account-deletion-requests";
import { getOrganizerProfile, saveOrganizerProfile } from "../lib/organizer-profiles";
import { decryptKyc, encryptKyc } from "../lib/kyc";
import { createPrivateUploadUrl, privateFile } from "../lib/objectStorage";
import { assertOrganizerFeeCollectionReady, createOrganizerFeeCollection, updateFromNylonTransaction } from "../lib/nylonpay";
import { recordOrganizerFeePaymentUpdate, failOrganizerFeePayment } from "../lib/organizer-fee-payments";
import { encryptSecureData } from "../lib/secure-data";
import { verifiedClerkIdentity } from "../lib/ticketing";

const router = Router();
const projection = "g.id, g.event_id AS \"eventId\", e.data->>'title' AS \"eventTitle\", g.user_id AS \"userId\", g.email, g.gate";
const APPLICATION_FEE = 50000;

function normalizeUgPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[37]\d{8}$/.test(local)) fail(400, "Enter an active Ugandan mobile number.");
  return `+256${local}`;
}

async function checkedUpload(owner: string, path: string) {
  const uploaded = await pool.query(
    "SELECT size,content_type FROM viticket_organizer_uploads WHERE owner=$1 AND object_path=$2 AND created_at>NOW()-INTERVAL '24 hours'",
    [owner, path],
  );
  if (!uploaded.rows[0]) fail(400, "Upload each required document before submitting.");
  const file = await privateFile(path);
  const [metadata] = await file.getMetadata();
  const size = Number(metadata.size);
  const contentType = String(metadata.contentType ?? "");
  if (size <= 0 || size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    fail(400, "Each document must be a JPEG, PNG or WebP image up to 5 MB.");
  }
  return { size, contentType };
}

async function account(id: string) {
  const [role, gates, team, application, isAdmin] = await Promise.all([
    pool.query("SELECT role FROM viticket_accounts WHERE id=$1", [id]),
    pool.query(`SELECT ${projection} FROM viticket_gate_assignments g JOIN viticket_events e ON e.id=g.event_id WHERE g.user_id=$1`, [id]),
    pool.query(`SELECT t.id,t.event_id AS "eventId",e.data->>'title' AS "eventTitle",t.user_id AS "userId",t.email,t.role,t.gate FROM viticket_event_team t JOIN viticket_events e ON e.id=t.event_id WHERE t.user_id=$1`, [id]),
    pool.query(`SELECT id,status,fee_amount AS "feeAmount",fee_status AS "feeStatus",admin_note AS "adminNote",created_at AS "submittedAt" FROM viticket_organizer_applications WHERE owner=$1`, [id]),
    isPlatformAdmin(id).catch(() => false),
  ]);
  const app = application.rows[0];
  return {
    id,
    role: role.rows[0]?.role ?? "buyer",
    isAdmin,
    organizerApplication: app ? {
      id: app.id,
      status: app.status,
      feeAmount: Number(app.feeAmount),
      feeStatus: app.feeStatus,
      submittedAt: new Date(app.submittedAt).toISOString(),
      adminNote: app.adminNote,
    } : null,
    assignments: gates.rows,
    teamAssignments: team.rows,
    organizerProfile: role.rows[0]?.role === "organizer" ? await getOrganizerProfile(id) : null,
  };
}
router.get("/account", async (_req, res): Promise<void> => {
  const owner = res.locals.owner as string | undefined;
  if (!owner) fail(401, "Sign in to view your account.");
  const [details, deletionRequest] = await Promise.all([account(owner), getAccountDeletionRequest(owner)]);
  res.json(GetAccountResponse.parse({
    ...details,
    deletionRequest: deletionRequest
      ? { id: deletionRequest.id, status: deletionRequest.status, requestedAt: new Date(deletionRequest.requestedAt).toISOString() }
      : null,
  }));
});
router.post("/account/deletion-request", async (req, res): Promise<void> => {
  const input = RequestAccountDeletionBody.parse(req.body);
  if (input.confirmation !== "DELETE") fail(400, "Type DELETE to request account deletion.");
  const owner = res.locals.owner as string | undefined;
  if (!owner) fail(401, "Sign in to request account deletion.");
  const { request, created } = await createAccountDeletionRequest(owner);
  res.status(created ? 201 : 200).json(RequestAccountDeletionResponse.parse({
    id: request.id,
    status: request.status,
    requestedAt: new Date(request.requestedAt).toISOString(),
  }));
});
router.put("/account/organizer-profile", async (req, res): Promise<void> => {
  if (res.locals.role !== "organizer") fail(403, "Only organizers can edit an organizer profile.");
  const input = UpdateOrganizerProfileBody.parse(req.body);
  const displayName = input.displayName.trim();
  const description = input.description.trim();
  const website = input.website?.trim() || null;
  if (displayName.length < 2) fail(400, "Enter an organizer name with at least two characters.");
  if (website) {
    let parsed: URL;
    try {
      parsed = new URL(website);
    } catch {
      fail(400, "Enter a valid website URL.");
    }
    if (!["https:", "http:"].includes(parsed.protocol)) fail(400, "Organizer websites must use http or https.");
  }
  const profile = await saveOrganizerProfile(res.locals.owner as string, { displayName, description, website });
  res.json(UpdateOrganizerProfileResponse.parse(profile));
});
router.post("/account/organizer-application/upload-url", async (req, res): Promise<void> => {
  const input = CreateOrganizerApplicationUploadBody.parse(req.body);
  if (!["image/jpeg", "image/png", "image/webp"].includes(input.contentType) || input.size > 5 * 1024 * 1024) {
    fail(400, "Upload a JPEG, PNG or WebP image up to 5 MB.");
  }
  const { uploadURL, objectPath } = await createPrivateUploadUrl();
  await pool.query(
    "INSERT INTO viticket_organizer_uploads(id,owner,object_path,content_type,size) VALUES($1,$2,$3,$4,$5)",
    [randomUUID(), res.locals.owner, objectPath, input.contentType, input.size],
  );
  res.json(CreateOrganizerApplicationUploadResponse.parse({ uploadURL, objectPath }));
});
router.post("/account/organizer-application", async (req, res): Promise<void> => {
  if (res.locals.role === "organizer") fail(409, "This account already has organizer access.");
  const input = SubmitOrganizerApplicationBody.parse(req.body);
  const nin = input.nin.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{10,20}$/.test(nin)) fail(400, "Enter a valid NIN.");
  const phonePrimary = normalizeUgPhone(input.phonePrimary);
  const phoneSecondary = normalizeUgPhone(input.phoneSecondary);
  if (phonePrimary === phoneSecondary) fail(400, "Enter two different active phone numbers.");
  const paths = [input.idFrontPath, input.idBackPath, input.organizerPhotoPath];
  if (new Set(paths).size !== paths.length) fail(400, "Upload a separate image for each required document.");
  await Promise.all(paths.map((path) => checkedUpload(res.locals.owner, path)));

  const existing = await pool.query<{ id: string; status: string; fee_status: string; fee_amount: number; payment_reference: string | null }>(
    "SELECT id,status,fee_status,fee_amount,payment_reference FROM viticket_organizer_applications WHERE owner=$1",
    [res.locals.owner],
  );
  const current = existing.rows[0];
  if (current?.status === "approved") fail(409, "Your organizer account is already approved.");
  if (current?.payment_reference) fail(409, "Finish or wait for your current organizer activation fee payment before changing documents.");
  const id = current?.id ?? randomUUID();
  const feeSatisfied = current?.fee_status === "paid" || current?.fee_status === "waived";
  const status = feeSatisfied ? "pending_review" : "pending_payment";
  const data = encryptKyc({
    nin,
    phonePrimary,
    phoneSecondary,
    idFrontPath: input.idFrontPath,
    idBackPath: input.idBackPath,
    organizerPhotoPath: input.organizerPhotoPath,
  });
  const saved = await pool.query(
    `INSERT INTO viticket_organizer_applications(id,owner,status,fee_status,fee_amount,data)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(owner) DO UPDATE SET
       status=CASE
         WHEN viticket_organizer_applications.fee_status IN ('paid','waived') THEN 'pending_review'
         ELSE EXCLUDED.status
       END,
       data=EXCLUDED.data,admin_note=NULL,updated_at=NOW()
     RETURNING id,status,fee_amount AS "feeAmount",fee_status AS "feeStatus",admin_note AS "adminNote",created_at AS "submittedAt"`,
    [id, res.locals.owner, status, current?.fee_status ?? "pending", current?.fee_amount ?? APPLICATION_FEE, JSON.stringify({ encryptedKyc: data })],
  );
  await pool.query("DELETE FROM viticket_organizer_uploads WHERE owner=$1 AND object_path=ANY($2::text[])", [res.locals.owner, paths]);
  res.status(current ? 200 : 201).json(SubmitOrganizerApplicationResponse.parse({
    ...saved.rows[0],
    feeAmount: Number(saved.rows[0].feeAmount),
    submittedAt: new Date(saved.rows[0].submittedAt).toISOString(),
  }));
});
router.post("/account/organizer-application/payment", async (_req, res): Promise<void> => {
  const existing = await pool.query<{
    id: string; status: string; fee_status: string; fee_amount: number; payment_reference: string | null;
    data: { encryptedKyc?: string };
  }>(
    "SELECT id,status,fee_status,fee_amount,payment_reference,data FROM viticket_organizer_applications WHERE owner=$1",
    [res.locals.owner],
  );
  const application = existing.rows[0];
  if (!application) fail(404, "Submit your organizer application documents first.");
  if (application.fee_status === "paid") fail(409, "Your organizer activation fee is already paid.");
  if (application.fee_status === "waived") fail(409, "Your organizer activation fee has been waived; no payment is due.");
  if (application.status === "approved") fail(409, "This organizer application is already approved.");
  if (application.status === "rejected") fail(409, "Update and resubmit your application before paying the fee.");
  let chargeAmount = Number(application.fee_amount);
  if (application.payment_reference) {
    res.json({
      amount: chargeAmount,
      currency: "UGX",
      status: "processing",
      message: "A fee payment request is already active. Approve it on your phone or wait for its final status; a second request was not created.",
      redirectUrl: null,
    });
    return;
  }
  const kyc = decryptKyc<{ phonePrimary: string }>(application.data.encryptedKyc ?? "");
  await assertOrganizerFeeCollectionReady(kyc.phonePrimary, chargeAmount);
  const reference = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{ status: string; fee_status: string; fee_amount: number; payment_reference: string | null }>(
      "SELECT status,fee_status,fee_amount,payment_reference FROM viticket_organizer_applications WHERE id=$1 FOR UPDATE",
      [application.id],
    );
    const latest = locked.rows[0];
    if (!latest) fail(404, "Organizer application not found.");
    if (latest.fee_status === "paid") fail(409, "Your organizer activation fee is already paid.");
    if (latest.fee_status === "waived") fail(409, "Your organizer activation fee has been waived; no payment is due.");
    if (latest.payment_reference) {
      await client.query("ROLLBACK");
      res.json({
        amount: Number(latest.fee_amount),
        currency: "UGX",
        status: "processing",
        message: "A fee payment request is already active. Approve it on your phone or wait for its final status; a second request was not created.",
        redirectUrl: null,
      });
      return;
    }
    chargeAmount = Number(latest.fee_amount);
    if (!Number.isInteger(chargeAmount) || chargeAmount < 500 || chargeAmount > APPLICATION_FEE) {
      fail(409, "This organizer activation fee is not available for payment.");
    }
    await client.query(
      "INSERT INTO viticket_organizer_fee_payments(id,application_id,reference,status,amount,phone_ciphertext) VALUES($1,$2,$3,'pending',$4,$5)",
      [randomUUID(), application.id, reference, chargeAmount, encryptSecureData({ phone: kyc.phonePrimary })],
    );
    await client.query(
      "UPDATE viticket_organizer_applications SET payment_reference=$1,updated_at=NOW() WHERE id=$2",
      [reference, application.id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  try {
    const identity = await verifiedClerkIdentity(res.locals.owner);
    const payment = await createOrganizerFeeCollection({
      amount: chargeAmount,
      phone: kyc.phonePrimary,
      reference,
      customerName: identity.name,
    });
    payment.on("processing", () => {
      void pool.query(
        "UPDATE viticket_organizer_fee_payments SET status='processing' WHERE reference=$1 AND status='pending'",
        [reference],
      );
    });
    payment.on("success", ({ transaction }) => {
      if (transaction) void recordOrganizerFeePaymentUpdate(updateFromNylonTransaction(transaction, "success"));
    });
    payment.on("failed", ({ transaction }) => {
      if (transaction) void recordOrganizerFeePaymentUpdate(updateFromNylonTransaction(transaction, "failed"));
    });
    payment.on("cancelled", ({ transaction }) => {
      if (transaction) void recordOrganizerFeePaymentUpdate(updateFromNylonTransaction(transaction, "cancelled"));
    });
    payment.on("error", ({ reason }) => {
      if (["AUTH", "VALIDATION", "LIMIT", "ACCOUNT"].includes(reason ?? "")) {
        void failOrganizerFeePayment(reference, `Mobile-money request could not start (${reason ?? "unknown provider error"}).`);
      }
    });
  } catch {
    // Keep the reference active after an ambiguous network error so a late
    // success cannot be followed by a second charge.
    console.error("Nylon Pay organizer fee request needs status reconciliation.");
  }
  res.json({
    amount: chargeAmount,
    currency: "UGX",
    status: "processing",
    message: `A UGX ${new Intl.NumberFormat("en-UG").format(chargeAmount)} mobile-money payment request is active. Approve it on your phone; do not submit another payment. Your application moves to review only after payment is verified.`,
    redirectUrl: null,
  });
});
router.get("/organizer/gates", async (_req, res) => {
  const result = await pool.query(`SELECT ${projection} FROM viticket_gate_assignments g JOIN viticket_events e ON e.id=g.event_id WHERE e.owner=$1 ORDER BY g.created_at DESC`, [res.locals.owner]);
  res.json(ListGateAssignmentsResponse.parse(result.rows));
});
router.post("/organizer/gates", async (req, res) => {
  const input = AssignGateBody.parse(req.body);
  const gate = input.gate.trim();
  if (!gate) fail(400, "Enter a gate name.");
  const event = await pool.query("SELECT data FROM viticket_events WHERE id=$1 AND owner=$2", [input.eventId, res.locals.owner]);
  if (!event.rows[0]) fail(404, "Event not found in your account.");
  const email = input.email.trim().toLowerCase();
  const users = await clerkClient.users.getUserList({ emailAddress: [email] });
  const user = users.data.find(u => u.emailAddresses.some(e => e.emailAddress.toLowerCase() === email && e.verification?.status === "verified"));
  if (!user) fail(400, "Staff must first sign up and verify this email address.");
  const result = await pool.query("INSERT INTO viticket_gate_assignments(id,event_id,user_id,email,gate) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_id,user_id,gate) DO UPDATE SET email=EXCLUDED.email RETURNING id", [randomUUID(), input.eventId, user.id, email, gate]);
  res.status(201).json(AssignGateResponse.parse({ id: result.rows[0].id, eventId: input.eventId, eventTitle: event.rows[0].data.title, userId: user.id, email, gate }));
});
router.delete("/organizer/gates/:id", async (req, res) => {
  const { id } = RevokeGateParams.parse(req.params);
  const result = await pool.query("DELETE FROM viticket_gate_assignments g USING viticket_events e WHERE g.id=$1 AND e.id=g.event_id AND e.owner=$2 RETURNING g.id", [id, res.locals.owner]);
  if (!result.rowCount) fail(404, "Assignment not found.");
  res.sendStatus(204);
});
router.get("/organizer/team", async (_req, res) => {
  const result = await pool.query(`SELECT t.id,t.event_id AS "eventId",e.data->>'title' AS "eventTitle",t.user_id AS "userId",t.email,t.role,t.gate FROM viticket_event_team t JOIN viticket_events e ON e.id=t.event_id WHERE e.owner=$1 ORDER BY t.created_at DESC`, [res.locals.owner]);
  res.json(ListEventTeamResponse.parse(result.rows));
});
router.post("/organizer/team", async (req, res) => {
  const input = AssignEventTeamBody.parse(req.body);
  const event = await pool.query("SELECT data FROM viticket_events WHERE id=$1 AND owner=$2", [input.eventId, res.locals.owner]);
  if (!event.rows[0]) fail(404, "Event not found in your account.");
  const email = input.email.trim().toLowerCase();
  const users = await clerkClient.users.getUserList({ emailAddress: [email] });
  const user = users.data.find(u => u.emailAddresses.some(e => e.emailAddress.toLowerCase() === email && e.verification?.status === "verified"));
  if (!user) fail(400, "Team members must first sign up and verify this email address.");
  const gate = input.role === "box_office" ? input.gate?.trim() : null;
  if (input.role === "box_office" && !gate) fail(400, "Enter a gate for the box-office assignment.");
  const result = await pool.query(
    "INSERT INTO viticket_event_team(id,event_id,user_id,email,role,gate) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(event_id,user_id,role) DO UPDATE SET email=EXCLUDED.email,gate=EXCLUDED.gate RETURNING id",
    [randomUUID(), input.eventId, user.id, email, input.role, gate],
  );
  res.status(201).json(AssignEventTeamResponse.parse({ id: result.rows[0].id, eventId: input.eventId, eventTitle: event.rows[0].data.title, userId: user.id, email, role: input.role, gate }));
});
router.delete("/organizer/team/:id", async (req, res) => {
  const { id } = RemoveEventTeamParams.parse(req.params);
  const result = await pool.query("DELETE FROM viticket_event_team t USING viticket_events e WHERE t.id=$1 AND e.id=t.event_id AND e.owner=$2 RETURNING t.id", [id, res.locals.owner]);
  if (!result.rowCount) fail(404, "Team assignment not found.");
  res.sendStatus(204);
});
export default router;
