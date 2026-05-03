import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, notificationsTable } from "@workspace/db";
import { serializeNotifications, unreadCountFor } from "../lib/notifications";

const router: IRouter = Router();

router.get("/me/notifications", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.json({ rows: [], unread: 0 });
    return;
  }
  const limitRaw = Number(req.query["limit"] ?? 30);
  const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? limitRaw : 30));
  const rows = await db
    .select()
    .from(notificationsTable)
    .where(eq(notificationsTable.userId, userId))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(limit);
  const serialized = await serializeNotifications(rows);
  const unread = await unreadCountFor(userId);
  res.json({ rows: serialized, unread });
});

router.post("/me/notifications/read", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const ids = Array.isArray(req.body?.ids)
    ? (req.body.ids as unknown[]).filter((v): v is number => typeof v === "number")
    : null;
  const now = new Date();
  if (ids && ids.length) {
    await db
      .update(notificationsTable)
      .set({ readAt: now })
      .where(
        and(
          eq(notificationsTable.userId, userId),
          inArray(notificationsTable.id, ids),
          isNull(notificationsTable.readAt),
        ),
      );
  } else {
    await db
      .update(notificationsTable)
      .set({ readAt: now })
      .where(and(eq(notificationsTable.userId, userId), isNull(notificationsTable.readAt)));
  }
  const rows = await db
    .select()
    .from(notificationsTable)
    .where(eq(notificationsTable.userId, userId))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(30);
  const serialized = await serializeNotifications(rows);
  const unread = await unreadCountFor(userId);
  res.json({ rows: serialized, unread });
});

export default router;
