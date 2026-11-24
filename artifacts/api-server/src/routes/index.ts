import { Router, type IRouter } from "express";
import healthRouter from "./health";
import ticketingRouter from "./ticketing";
import offlineRouter from "./offline";
import notificationsRouter from "./notifications";
import payoutsRouter from "./payouts";
import adminRouter from "./admin";
import webhooksRouter from "./webhooks";
import sharesRouter from "./shares";
import presenceRouter from "./presence";
import siteVisitsRouter from "./site-visits";

const router: IRouter = Router();

router.use(healthRouter);
router.use(webhooksRouter);
router.use(sharesRouter);
router.use(presenceRouter);
router.use(siteVisitsRouter);
router.use(ticketingRouter);
router.use(adminRouter);
router.use(offlineRouter);
router.use(notificationsRouter);
router.use(payoutsRouter);

export default router;
