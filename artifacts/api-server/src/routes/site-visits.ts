import { Router } from "express";
import { RecordSiteVisitBody, RecordSiteVisitResponse } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { accountContext } from "../middlewares/account";
import { fail } from "../lib/ticketing";
import { insertSiteVisit, isAllowedSiteVisitRoute, removeOldSiteVisitData } from "../lib/site-visits";

const router = Router();
router.use(accountContext);

router.post("/analytics/visit", async (req, res): Promise<void> => {
  const input = RecordSiteVisitBody.parse(req.body);
  if (!isAllowedSiteVisitRoute(input.channel, input.route)) fail(400, "That visit screen is not supported.");
  await removeOldSiteVisitData();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await insertSiteVisit(client, input);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  res.json(RecordSiteVisitResponse.parse({ accepted: true }));
});

export default router;
