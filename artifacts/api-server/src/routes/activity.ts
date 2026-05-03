import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, groupsTable, groupMembersTable, usersTable } from "@workspace/db";
import { serializeUser } from "../lib/serialize";
import { computeWeeklyScores, projectBasisPoints, startOfWeek, nextWeek } from "../lib/activity";
import { BAGS_CONFIG } from "../lib/bags";
import { runGroupRebalance } from "../lib/rebalance";

const router: IRouter = Router();

router.get("/groups/:id/activity", async (req, res): Promise<void> => {
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const groupId = Number(idRaw);
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const ws = startOfWeek();
  const scores = await computeWeeklyScores(groupId, ws);
  const memberRows = await db
    .select({ m: groupMembersTable, u: usersTable })
    .from(groupMembersTable)
    .innerJoin(usersTable, eq(groupMembersTable.userId, usersTable.id))
    .where(eq(groupMembersTable.groupId, groupId));

  const currentByUser = new Map<number, number>();
  for (const r of memberRows) currentByUser.set(r.u.id, r.m.basisPoints);

  const projected = projectBasisPoints(scores, currentByUser, BAGS_CONFIG.protocolBps);

  const rows = memberRows.map((r) => {
    const s = scores.find((x) => x.userId === r.u.id);
    const cur = r.m.basisPoints;
    const next = projected.get(r.u.id) ?? cur;
    return {
      user: serializeUser(r.u),
      messages: s?.messages ?? 0,
      tipsReceivedUsd: s?.tipsReceivedUsd ?? 0,
      reactionsReceived: s?.reactionsReceived ?? 0,
      score: s?.score ?? 0,
      currentBasisPoints: cur,
      projectedBasisPoints: next,
      delta: next - cur,
    };
  });

  res.json({
    groupId,
    weekStart: ws.toISOString(),
    nextRebalanceAt: nextWeek().toISOString(),
    rows,
    totalScore: rows.reduce((s, r) => s + r.score, 0),
  });
});

router.post("/groups/:id/rebalance", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const groupId = Number(idRaw);
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, groupId));
  if (!group) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  const [adminMember] = await db
    .select()
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, groupId),
        eq(groupMembersTable.userId, userId),
      ),
    );
  if (!adminMember || adminMember.role !== "admin") {
    res.status(401).json({ error: "Only the group admin can trigger a rebalance" });
    return;
  }

  const result = await runGroupRebalance(group, userId);
  res.json(result);
});

export default router;
