import { Router, type IRouter } from "express";
import healthRouter from "./health";
import ticketingRouter from "./ticketing";
import offlineRouter from "./offline";

const router: IRouter = Router();

router.use(healthRouter);
router.use(ticketingRouter);
router.use(offlineRouter);

export default router;
