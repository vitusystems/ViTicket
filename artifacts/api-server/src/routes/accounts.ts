import { Router } from "express";
import { clerkClient } from "@clerk/express";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { GetAccountResponse, BecomeOrganizerResponse, ListGateAssignmentsResponse, AssignGateBody, AssignGateResponse, RevokeGateParams, ListEventTeamResponse, AssignEventTeamBody, AssignEventTeamResponse, RemoveEventTeamParams } from "@workspace/api-zod";
import { fail } from "../lib/ticketing";

const router = Router();
const projection = "g.id, g.event_id AS \"eventId\", e.data->>'title' AS \"eventTitle\", g.user_id AS \"userId\", g.email, g.gate";
async function account(id: string) {
  const [role, gates, team] = await Promise.all([
    pool.query("SELECT role FROM viticket_accounts WHERE id=$1", [id]),
    pool.query(`SELECT ${projection} FROM viticket_gate_assignments g JOIN viticket_events e ON e.id=g.event_id WHERE g.user_id=$1`, [id]),
    pool.query(`SELECT t.id,t.event_id AS "eventId",e.data->>'title' AS "eventTitle",t.user_id AS "userId",t.email,t.role,t.gate FROM viticket_event_team t JOIN viticket_events e ON e.id=t.event_id WHERE t.user_id=$1`, [id]),
  ]);
  return { id, role: role.rows[0].role, assignments: gates.rows, teamAssignments: team.rows };
}
router.get("/account", async (_req, res) => { res.json(GetAccountResponse.parse(await account(res.locals.owner))); });
// Organizer enrollment only permits creation/management of the user's own events.
// It never grants access to another organizer's events or seeded examples.
router.post("/account/organizer", async (_req, res) => {
  await pool.query("UPDATE viticket_accounts SET role='organizer' WHERE id=$1", [res.locals.owner]);
  res.json(BecomeOrganizerResponse.parse(await account(res.locals.owner)));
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
