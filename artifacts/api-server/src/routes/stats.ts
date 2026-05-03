import { Router, type IRouter } from "express";
import { desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  groupsTable,
  groupMembersTable,
  usersTable,
  feedEventsTable,
} from "@workspace/db";
import { GetFeedQueryParams } from "@workspace/api-zod";
import { serializeGroup, serializeUser } from "../lib/serialize";
import { BAGS_CONFIG } from "../lib/bags";

const router: IRouter = Router();

router.get("/stats/global", async (_req, res): Promise<void> => {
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

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [{ launched24h = 0 } = { launched24h: 0 }] = await db
    .select({ launched24h: sql<number>`count(*)::int` })
    .from(groupsTable)
    .where(gte(groupsTable.createdAt, since));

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

  const protocolFees = (Number(totalFees) * BAGS_CONFIG.protocolBps) / 10000;

  res.json({
    totalGroups: Number(totalGroups),
    totalMembers: Number(totalMembers),
    totalHolders: Number(totalHolders),
    totalVolumeUsd: Number(totalVolume),
    totalFeesPaidUsd: Number(totalFees),
    protocolFeesUsd: protocolFees,
    groupsLaunched24h: Number(launched24h),
    topGroups: top.map((g) => serializeGroup(g, cmap.get(g.id) ?? 0)),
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
