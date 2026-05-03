import { Router, type IRouter } from "express";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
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
import {
  computeWeeklyScoresMany,
  projectBasisPoints,
  startOfWeek,
} from "../lib/activity";

const router: IRouter = Router();

async function attachMessageCount24h(groupIds: number[]) {
  if (groupIds.length === 0) return new Map<number, number>();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      groupId: messagesTable.groupId,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(
      and(
        inArray(messagesTable.groupId, groupIds),
        gte(messagesTable.createdAt, since),
      ),
    )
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
  const msg24Map = await attachMessageCount24h(ids);

  const protocolFees = (Number(totalFees) * BAGS_CONFIG.protocolBps) / 10000;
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

  // Per-user, per-day message counts for last 7 days → 7-element sparkline.
  const sparkSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  sparkSince.setUTCHours(0, 0, 0, 0);
  const sparkRows = await db
    .select({
      userId: messagesTable.userId,
      day: sql<string>`to_char(date_trunc('day', ${messagesTable.createdAt}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(
      and(
        inArray(messagesTable.userId, userIds),
        gte(messagesTable.createdAt, sparkSince),
      ),
    )
    .groupBy(
      messagesTable.userId,
      sql`date_trunc('day', ${messagesTable.createdAt})`,
    );
  const sparkMap = new Map<number, number[]>();
  const dayKeys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    d.setUTCHours(0, 0, 0, 0);
    dayKeys.push(d.toISOString().slice(0, 10));
  }
  for (const id of userIds) sparkMap.set(id, dayKeys.map(() => 0));
  for (const r of sparkRows) {
    const arr = sparkMap.get(r.userId);
    if (!arr) continue;
    const idx = dayKeys.indexOf(r.day);
    if (idx >= 0) arr[idx] = Number(r.count);
  }

  // Top group + per-group bps for activity-share calculation.
  const topRows = await db
    .select({
      userId: groupMembersTable.userId,
      groupId: groupMembersTable.groupId,
      ticker: groupsTable.ticker,
      bps: groupMembersTable.basisPoints,
      fees: groupMembersTable.lifetimeFeesUsd,
    })
    .from(groupMembersTable)
    .innerJoin(groupsTable, eq(groupsTable.id, groupMembersTable.groupId))
    .where(inArray(groupMembersTable.userId, userIds))
    .orderBy(desc(groupMembersTable.lifetimeFeesUsd));

  const topMap = new Map<number, { id: number; ticker: string }>();
  const userGroups = new Map<number, { groupId: number; bps: number }[]>();
  for (const r of topRows) {
    if (!topMap.has(r.userId)) topMap.set(r.userId, { id: r.groupId, ticker: r.ticker });
    let arr = userGroups.get(r.userId);
    if (!arr) {
      arr = [];
      userGroups.set(r.userId, arr);
    }
    arr.push({ groupId: r.groupId, bps: r.bps });
  }

  // Compute activity share: avg over user's groups of (their score / group total score).
  // Batched: one set of queries for all involved groups instead of N×4.
  const ws = startOfWeek();
  const allGroupIds = [...new Set(topRows.map((r) => r.groupId))];
  const scoresByGroup = await computeWeeklyScoresMany(allGroupIds, ws);
  const scoreCache = new Map<number, Map<number, number>>();
  const totalCache = new Map<number, number>();
  for (const [gid, scores] of scoresByGroup) {
    scoreCache.set(gid, new Map(scores.map((s) => [s.userId, s.score])));
    totalCache.set(gid, scores.reduce((s, x) => s + x.score, 0));
  }

  const rows = memberAgg
    .map((r) => {
      const u = userMap.get(r.userId);
      if (!u) return null;
      const groups = userGroups.get(r.userId) ?? [];
      // Activity share averaged across user's groups (groups with zero total
      // contribute 0). Founder-grant share = 1 - chatActivityShare for the UI.
      let chatShareSum = 0;
      let chatShareDen = 0;
      for (const g of groups) {
        const total = totalCache.get(g.groupId) ?? 0;
        const userScore = scoreCache.get(g.groupId)?.get(r.userId) ?? 0;
        if (total > 0) {
          chatShareSum += userScore / total;
          chatShareDen += 1;
        }
      }
      const chatActivityShare = chatShareDen > 0 ? chatShareSum / chatShareDen : 0;
      const lifetime = Number(r.lifetimeFees);
      return {
        user: serializeUser(u),
        totalLifetimeFeesUsd: lifetime,
        chatFeesUsd: Math.round(lifetime * chatActivityShare * 100) / 100,
        founderFeesUsd: Math.round(lifetime * (1 - chatActivityShare) * 100) / 100,
        chatActivityShare: Math.round(chatActivityShare * 1000) / 1000,
        groupCount: Number(r.groupCount),
        messageCount: msgMap.get(r.userId) ?? 0,
        sparkline7d: sparkMap.get(r.userId) ?? [],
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
  const msg24Map = await attachMessageCount24h(groupIds);

  const totalLifetimeFeesUsd = memberRows.reduce(
    (s, r) => s + Number(r.m.lifetimeFeesUsd),
    0,
  );

  // Batched: one set of queries for scoring + one for member basis points,
  // shared across all the user's groups.
  const ws = startOfWeek();
  const scoresByGroup = await computeWeeklyScoresMany(groupIds, ws);
  const allMembers = groupIds.length
    ? await db
        .select({
          groupId: groupMembersTable.groupId,
          userId: groupMembersTable.userId,
          basisPoints: groupMembersTable.basisPoints,
        })
        .from(groupMembersTable)
        .where(inArray(groupMembersTable.groupId, groupIds))
    : [];
  const bpsByGroup = new Map<number, Map<number, number>>();
  for (const m of allMembers) {
    let inner = bpsByGroup.get(m.groupId);
    if (!inner) {
      inner = new Map();
      bpsByGroup.set(m.groupId, inner);
    }
    inner.set(m.userId, m.basisPoints);
  }

  const enriched = memberRows.map((r) => {
    const scores = scoresByGroup.get(r.g.id) ?? [];
    const currentByUser = bpsByGroup.get(r.g.id) ?? new Map<number, number>();
    const projected = projectBasisPoints(scores, currentByUser, BAGS_CONFIG.protocolBps);
    const userScore = scores.find((s) => s.userId === userId)?.score ?? 0;
    const projBps = projected.get(userId) ?? r.m.basisPoints;
    return {
      group: serializeGroup(r.g, cmap.get(r.g.id) ?? 0, {
        messageCount24h: msg24Map.get(r.g.id) ?? 0,
      }),
      basisPoints: r.m.basisPoints,
      projectedBasisPoints: projBps,
      projectedDelta: projBps - r.m.basisPoints,
      weeklyActivityScore: userScore,
      role: r.m.role,
      lifetimeFeesUsd: r.m.lifetimeFeesUsd,
      joinedAt: r.m.joinedAt.toISOString(),
    };
  });

  res.json({ totalLifetimeFeesUsd, rows: enriched });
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
