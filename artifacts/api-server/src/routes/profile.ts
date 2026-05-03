import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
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
  const viewerId = req.session.userId ?? null;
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

  // Recent messages by this user, gated by viewer membership of each group.
  const viewerGroupIds = new Set<number>();
  if (viewerId != null) {
    const viewerMemberships = await db
      .select({ groupId: groupMembersTable.groupId })
      .from(groupMembersTable)
      .where(eq(groupMembersTable.userId, viewerId));
    for (const m of viewerMemberships) viewerGroupIds.add(m.groupId);
  }
  const recentRaw = await db
    .select()
    .from(messagesTable)
    .where(and(eq(messagesTable.userId, user.id), sql`${messagesTable.deletedAt} is null`))
    .orderBy(desc(messagesTable.createdAt))
    .limit(10);
  const recentMessages = recentRaw.map((m) => {
    const visible = viewerId === user.id || viewerGroupIds.has(m.groupId);
    const g = gMap.get(m.groupId);
    return {
      id: m.id,
      groupId: m.groupId,
      groupTicker: g?.ticker ?? "",
      content: visible ? m.content : null,
      imageUrl: visible ? m.imageUrl : null,
      createdAt: m.createdAt.toISOString(),
      gated: !visible,
    };
  });

  res.json({
    user: serializeUser(user),
    totalLifetimeFeesUsd: totalLifetime,
    groupCount: memberships.length,
    messageCount: Number(msgCount ?? 0),
    totalTipsReceivedUsd: Number(tipsRecv ?? 0),
    memberships: rows.sort((a, b) => b.lifetimeFeesUsd - a.lifetimeFeesUsd),
    recentMessages,
  });
});

export default router;
