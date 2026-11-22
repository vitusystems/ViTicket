import { Router } from "express";
import { RecordPresenceHeartbeatBody, RecordPresenceHeartbeatResponse } from "@workspace/api-zod";
import { accountContext } from "../middlewares/account";
import { PRESENCE_TTL_SECONDS, recordPresenceHeartbeat } from "../lib/presence";

const router = Router();

router.use(accountContext);

router.post("/presence/heartbeat", async (req, res): Promise<void> => {
  const { sessionId } = RecordPresenceHeartbeatBody.parse(req.body);
  const accountId = typeof res.locals.owner === "string" ? res.locals.owner : null;
  await recordPresenceHeartbeat(sessionId, accountId);
  res.json(RecordPresenceHeartbeatResponse.parse({ accepted: true, expiresInSeconds: PRESENCE_TTL_SECONDS }));
});

export default router;
