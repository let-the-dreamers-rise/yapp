import { Router, type IRouter } from "express";
import { desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  groupsTable,
  groupMembersTable,
  usersTable,
  feedEventsTable,
  messagesTable,
  tipsTable,
} from "@workspace/db";
import { GetFeedQueryParams, GetLeaderboardQueryParams } from "@workspace/api-zod";
import { serializeGroup, serializeUser } from "../lib/serialize";
import { BAGS_CONFIG } from "../lib/bags";

const router: IRouter = Router();

async function attachMessageCount24h(groups: typeof groupsTable.$inferSelect[]) {
  if (groups.length === 0) return new Map<number, number>();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      groupId: messagesTable.groupId,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(gte(messagesTable.createdAt, since))
    .groupBy(messagesTable.groupId);
  return new Map(rows.map((r) => [r.groupId, Number(r.count)]));
}

router.get("/stats/global", async (_req, res): Promise<void> => {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [{ totalGroups = 0 } = { totalGroups: 0 }] = await db
    .select({ totalGroups: sql<number>`count(*)::int` })
    .from(groupsTable);
  const [{ totalMembers = 0 } = { totalMembers: 0 }] = await db
    .select({ totalMembers: sql<number>`count(*)::int` })
    .from(groupMembersTable);
  const [
    { totalVolume = 0, totalFees = 0, totalHolders = 0 } = {
      totalVolume: 0,
      totalFees: 0,
      totalHolders: 0,
    },
  ] = await db
    .select({
      totalVolume: sql<number>`coalesce(sum(${groupsTable.volume24hUsd}),0)::float`,
      totalFees: sql<number>`coalesce(sum(${groupsTable.lifetimeFeesUsd}),0)::float`,
      totalHolders: sql<number>`coalesce(sum(${groupsTable.holderCount}),0)::int`,
    })
    .from(groupsTable);

  const [{ totalMessages = 0 } = { totalMessages: 0 }] = await db
    .select({ totalMessages: sql<number>`count(*)::int` })
    .from(messagesTable);

  const [{ launched24h = 0 } = { launched24h: 0 }] = await db
    .select({ launched24h: sql<number>`count(*)::int` })
    .from(groupsTable)
    .where(gte(groupsTable.createdAt, since24h));

  const [{ tippedThisWeek = 0 } = { tippedThisWeek: 0 }] = await db
    .select({
      tippedThisWeek: sql<number>`coalesce(sum(${tipsTable.amountUsd}),0)::float`,
    })
    .from(tipsTable)
    .where(gte(tipsTable.createdAt, since7d));

  const top = await db
    .select()
    .from(groupsTable)
    .orderBy(desc(groupsTable.volume24hUsd))
    .limit(8);

  const ids = top.map((g) => g.id);
  const counts = ids.length
    ? await db
        .select({
          groupId: groupMembersTable.groupId,
          count: sql<number>`count(*)::int`,
        })
        .from(groupMembersTable)
        .where(inArray(groupMembersTable.groupId, ids))
        .groupBy(groupMembersTable.groupId)
    : [];
  const cmap = new Map(counts.map((c) => [c.groupId, Number(c.count)]));
  const msg24Map = await attachMessageCount24h(top);

  const protocolFees = (Number(totalFees) * BAGS_CONFIG.protocolBps) / 10000;
  // Fees redistributed to chatters this week ≈ tipped + (weekly fees * member share).
  // Approximate weekly group fees as 1/52 of lifetime, distributed across the member budget.
  const memberBudgetShare = (10000 - BAGS_CONFIG.protocolBps) / 10000;
  const weeklyGroupFeesEst = (Number(totalFees) / 52) * memberBudgetShare;
  const weeklyFeesRedistributedUsd = Number(tippedThisWeek) + weeklyGroupFeesEst;

  res.json({
    totalGroups: Number(totalGroups),
    totalMembers: Number(totalMembers),
    totalHolders: Number(totalHolders),
    totalMessages: Number(totalMessages),
    totalVolumeUsd: Number(totalVolume),
    totalFeesPaidUsd: Number(totalFees),
    protocolFeesUsd: protocolFees,
    weeklyFeesRedistributedUsd,
    groupsLaunched24h: Number(launched24h),
    topGroups: top.map((g) =>
      serializeGroup(g, cmap.get(g.id) ?? 0, { messageCount24h: msg24Map.get(g.id) ?? 0 }),
    ),
  });
});

router.get("/leaderboard", async (req, res): Promise<void> => {
  const parsed = GetLeaderboardQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const limit = parsed.data.limit ?? 25;

  // Aggregate per user: lifetime fees across all memberships, group count, message count, top group.
  const memberAgg = await db
    .select({
      userId: groupMembersTable.userId,
      lifetimeFees: sql<number>`coalesce(sum(${groupMembersTable.lifetimeFeesUsd}),0)::float`,
      groupCount: sql<number>`count(distinct ${groupMembersTable.groupId})::int`,
    })
    .from(groupMembersTable)
    .groupBy(groupMembersTable.userId)
    .orderBy(desc(sql`coalesce(sum(${groupMembersTable.lifetimeFeesUsd}),0)::float`))
    .limit(limit);

  if (memberAgg.length === 0) {
    res.json({ rows: [] });
    return;
  }

  const userIds = memberAgg.map((r) => r.userId);
  const users = await db.select().from(usersTable).where(inArray(usersTable.id, userIds));
  const userMap = new Map(users.map((u) => [u.id, u]));

  const msgCounts = await db
    .select({
      userId: messagesTable.userId,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(inArray(messagesTable.userId, userIds))
    .groupBy(messagesTable.userId);
  const msgMap = new Map(msgCounts.map((m) => [m.userId, Number(m.count)]));

  // Top group per user — the membership with the highest lifetime fees.
  const topRows = await db
    .select({
      userId: groupMembersTable.userId,
      groupId: groupMembersTable.groupId,
      ticker: groupsTable.ticker,
      fees: groupMembersTable.lifetimeFeesUsd,
    })
    .from(groupMembersTable)
    .innerJoin(groupsTable, eq(groupsTable.id, groupMembersTable.groupId))
    .where(inArray(groupMembersTable.userId, userIds))
    .orderBy(desc(groupMembersTable.lifetimeFeesUsd));
  const topMap = new Map<number, { id: number; ticker: string }>();
  for (const r of topRows) {
    if (!topMap.has(r.userId)) topMap.set(r.userId, { id: r.groupId, ticker: r.ticker });
  }

  const rows = memberAgg
    .map((r) => {
      const u = userMap.get(r.userId);
      if (!u) return null;
      return {
        user: serializeUser(u),
        totalLifetimeFeesUsd: Number(r.lifetimeFees),
        groupCount: Number(r.groupCount),
        messageCount: msgMap.get(r.userId) ?? 0,
        topGroup: topMap.get(r.userId) ?? null,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  res.json({ rows });
});

router.get("/me/holdings", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }

  const memberRows = await db
    .select({ m: groupMembersTable, g: groupsTable })
    .from(groupMembersTable)
    .innerJoin(groupsTable, eq(groupsTable.id, groupMembersTable.groupId))
    .where(eq(groupMembersTable.userId, userId))
    .orderBy(desc(groupMembersTable.lifetimeFeesUsd));

  const groupIds = memberRows.map((r) => r.g.id);
  const counts = groupIds.length
    ? await db
        .select({
          groupId: groupMembersTable.groupId,
          count: sql<number>`count(*)::int`,
        })
        .from(groupMembersTable)
        .where(inArray(groupMembersTable.groupId, groupIds))
        .groupBy(groupMembersTable.groupId)
    : [];
  const cmap = new Map(counts.map((c) => [c.groupId, Number(c.count)]));

  const totalLifetimeFeesUsd = memberRows.reduce(
    (s, r) => s + Number(r.m.lifetimeFeesUsd),
    0,
  );

  res.json({
    totalLifetimeFeesUsd,
    rows: memberRows.map((r) => ({
      group: serializeGroup(r.g, cmap.get(r.g.id) ?? 0),
      basisPoints: r.m.basisPoints,
      role: r.m.role,
      lifetimeFeesUsd: r.m.lifetimeFeesUsd,
      joinedAt: r.m.joinedAt.toISOString(),
    })),
  });
});

router.get("/feed", async (req, res): Promise<void> => {
  const parsed = GetFeedQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const limit = parsed.data.limit ?? 30;

  const rows = await db
    .select({
      f: feedEventsTable,
      g: groupsTable,
      u: usersTable,
    })
    .from(feedEventsTable)
    .innerJoin(groupsTable, eq(feedEventsTable.groupId, groupsTable.id))
    .innerJoin(usersTable, eq(feedEventsTable.actorId, usersTable.id))
    .orderBy(desc(feedEventsTable.createdAt))
    .limit(limit);

  const ids = rows.map((r) => r.g.id);
  const counts = ids.length
    ? await db
        .select({
          groupId: groupMembersTable.groupId,
          count: sql<number>`count(*)::int`,
        })
        .from(groupMembersTable)
        .where(inArray(groupMembersTable.groupId, ids))
        .groupBy(groupMembersTable.groupId)
    : [];
  const cmap = new Map(counts.map((c) => [c.groupId, Number(c.count)]));

  res.json(
    rows.map((r) => ({
      id: r.f.id,
      kind: r.f.kind,
      group: serializeGroup(r.g, cmap.get(r.g.id) ?? 0),
      actor: serializeUser(r.u),
      summary: r.f.summary,
      amountUsd: r.f.amountUsd,
      createdAt: r.f.createdAt.toISOString(),
    })),
  );
});

export default router;
