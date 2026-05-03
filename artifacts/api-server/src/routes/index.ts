import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import groupsRouter from "./groups";
import membersRouter from "./members";
import messagesRouter from "./messages";
import activityRouter from "./activity";
import statsRouter from "./stats";
import tradesRouter from "./trades";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(groupsRouter);
router.use(membersRouter);
router.use(messagesRouter);
router.use(activityRouter);
router.use(statsRouter);
router.use(tradesRouter);

export default router;
