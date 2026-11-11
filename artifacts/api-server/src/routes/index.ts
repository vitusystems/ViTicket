import { Router, type IRouter } from "express";
import healthRouter from "./health";
import ticketingRouter from "./ticketing";
import offlineRouter from "./offline";
import notificationsRouter from "./notifications";
import payoutsRouter from "./payouts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(ticketingRouter);
router.use(offlineRouter);
router.use(notificationsRouter);
router.use(payoutsRouter);

export default router;
