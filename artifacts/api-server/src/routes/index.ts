import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import groupsRouter from "./groups";
import membersRouter from "./members";
import messagesRouter from "./messages";
import activityRouter from "./activity";
import statsRouter from "./stats";
import tradesRouter from "./trades";
import storageRouter from "./storage";
import notificationsRouter from "./notifications";
import searchRouter from "./search";
import profileRouter from "./profile";
import devRouter from "./dev";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(groupsRouter);
router.use(membersRouter);
router.use(messagesRouter);
router.use(activityRouter);
router.use(statsRouter);
router.use(tradesRouter);
router.use(storageRouter);
router.use(notificationsRouter);
router.use(searchRouter);
router.use(profileRouter);
router.use(devRouter);

export default router;
