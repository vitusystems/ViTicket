import { Router } from "express";
import {
  GetPushConfigResponse, SavePushSubscriptionBody, RemovePushSubscriptionBody,
} from "@workspace/api-zod";
import { pushPublicConfig, removePushSubscription, savePushSubscription } from "../lib/push";

const router = Router();
router.get("/notifications/push/config", (_req, res): void => {
  res.json(GetPushConfigResponse.parse(pushPublicConfig()));
});
router.post("/notifications/push/subscriptions", async (req, res): Promise<void> => {
  const input = SavePushSubscriptionBody.parse(req.body);
  await savePushSubscription(res.locals.owner, input);
  res.sendStatus(204);
});
router.delete("/notifications/push/subscriptions", async (req, res): Promise<void> => {
  const input = RemovePushSubscriptionBody.parse(req.body);
  await removePushSubscription(res.locals.owner, input.endpoint);
  res.sendStatus(204);
});
export default router;
