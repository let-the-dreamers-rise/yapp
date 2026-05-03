import { Router, type IRouter } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  groupsTable,
  groupMembersTable,
  messagesTable,
  tipsTable,
} from "@workspace/db";
import { serializeUser, serializeGroup } from "../lib/serialize";
import { computeWeeklyScores, startOfWeek } from "../lib/activity";

const router: IRouter = Router();

router.get("/users/:handle", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.handle) ? req.params.handle[0] : req.params.handle;
  const handle = (raw ?? "").replace(/^@/, "").toLowerCase();
  if (!handle) {
    res.status(400).json({ error: "Invalid handle" });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.xHandle, handle));
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const memberships = await db
    .select()
    .from(groupMembersTable)
    .where(eq(groupMembersTable.userId, user.id));
  const groupIds = memberships.map((m) => m.groupId);
  const groups = groupIds.length
    ? await db.select().from(groupsTable).where(inArray(groupsTable.id, groupIds))
    : [];
  const gMap = new Map(groups.map((g) => [g.id, g]));

  const [{ msgCount } = { msgCount: 0 }] = await db
    .select({ msgCount: sql<number>`count(*)::int` })
    .from(messagesTable)
    .where(eq(messagesTable.userId, user.id));

  const [{ tipsRecv } = { tipsRecv: 0 }] = await db
    .select({ tipsRecv: sql<number>`coalesce(sum(${tipsTable.amountUsd}), 0)::float` })
    .from(tipsTable)
    .where(eq(tipsTable.toUserId, user.id));

  // Build holding rows with projected splits per group
  const rows = [];
  let totalLifetime = 0;
  for (const m of memberships) {
    const g = gMap.get(m.groupId);
    if (!g) continue;
    const scores = await computeWeeklyScores(g.id, startOfWeek());
    const total = scores.reduce((s, r) => s + r.score, 0);
    const mine = scores.find((s) => s.userId === user.id);
    const myScore = mine?.score ?? 0;
    const carry = m.basisPoints / Math.max(1, 10000 - 500);
    const projShare = total > 0 ? 0.7 * (myScore / total) + 0.3 * carry : carry;
    const projectedBps = Math.round(projShare * (10000 - 500));
    totalLifetime += m.lifetimeFeesUsd;
    rows.push({
      group: serializeGroup(g, 0),
      basisPoints: m.basisPoints,
      projectedBasisPoints: projectedBps,
      projectedDelta: projectedBps - m.basisPoints,
      weeklyActivityScore: myScore,
      role: m.role,
      lifetimeFeesUsd: m.lifetimeFeesUsd,
      joinedAt: m.joinedAt.toISOString(),
    });
  }

  res.json({
    user: serializeUser(user),
    totalLifetimeFeesUsd: totalLifetime,
    groupCount: memberships.length,
    messageCount: Number(msgCount ?? 0),
    totalTipsReceivedUsd: Number(tipsRecv ?? 0),
    memberships: rows.sort((a, b) => b.lifetimeFeesUsd - a.lifetimeFeesUsd),
  });
});

export default router;
