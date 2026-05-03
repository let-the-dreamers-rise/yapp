import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  groupsTable,
  groupMembersTable,
  usersTable,
  messagesTable,
  type GroupRow,
  type UserRow,
} from "@workspace/db";
import { CreateGroupBody, ListGroupsQueryParams, PatchGroupBody } from "@workspace/api-zod";
import { serializeGroup, serializeMember, serializeMessage, serializeUser } from "../lib/serialize";
import { launchGroupCoin, BAGS_CONFIG } from "../lib/bags";
import { computeWeeklyScores, startOfWeek } from "../lib/activity";
import { recordFeedEvent } from "../lib/feed";
import { reconcileIfStale } from "../lib/holder";

const router: IRouter = Router();

async function attachMemberCount(groups: GroupRow[]) {
  if (groups.length === 0) return [];
  const ids = groups.map((g) => g.id);
  const counts = await db
    .select({
      groupId: groupMembersTable.groupId,
      count: sql<number>`count(*)::int`,
    })
    .from(groupMembersTable)
    .where(inArray(groupMembersTable.groupId, ids))
    .groupBy(groupMembersTable.groupId);
  const map = new Map(counts.map((c) => [c.groupId, Number(c.count)]));

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const msgCounts = await db
    .select({
      groupId: messagesTable.groupId,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(
      and(
        inArray(messagesTable.groupId, ids),
        sql`${messagesTable.createdAt} >= ${since}`,
      ),
    )
    .groupBy(messagesTable.groupId);
  const mmap = new Map(msgCounts.map((c) => [c.groupId, Number(c.count)]));

  return groups.map((g) =>
    serializeGroup(g, map.get(g.id) ?? 0, { messageCount24h: mmap.get(g.id) ?? 0 }),
  );
}

router.get("/groups", async (req, res): Promise<void> => {
  const parsed = ListGroupsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { filter, limit } = parsed.data;
  const lim = limit ?? 30;

  let rows: GroupRow[];
  if (filter === "trending") {
    rows = await db
      .select()
      .from(groupsTable)
      .orderBy(desc(groupsTable.volume24hUsd))
      .limit(lim);
  } else if (filter === "mine") {
    const userId = req.session.userId;
    if (!userId) {
      res.json([]);
      return;
    }
    const myGroupIds = await db
      .select({ groupId: groupMembersTable.groupId })
      .from(groupMembersTable)
      .where(eq(groupMembersTable.userId, userId));
    if (myGroupIds.length === 0) {
      res.json([]);
      return;
    }
    rows = await db
      .select()
      .from(groupsTable)
      .where(inArray(groupsTable.id, myGroupIds.map((r) => r.groupId)))
      .orderBy(desc(groupsTable.createdAt))
      .limit(lim);
  } else {
    rows = await db
      .select()
      .from(groupsTable)
      .orderBy(desc(groupsTable.createdAt))
      .limit(lim);
  }

  res.json(await attachMemberCount(rows));
});

router.post("/groups", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const parsed = CreateGroupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const totalBps = parsed.data.members.reduce((s, m) => s + m.basisPoints, 0);
  if (totalBps + BAGS_CONFIG.protocolBps > 10000) {
    res.status(400).json({
      error: `Member splits + protocol BPS (${BAGS_CONFIG.protocolBps}) exceed 10000`,
    });
    return;
  }

  const tickerNorm = parsed.data.ticker.toUpperCase().replace(/^\$/, "");

  // Resolve / create users for each member input
  const memberUsers: { input: typeof parsed.data.members[number]; user: UserRow }[] = [];
  for (const m of parsed.data.members) {
    const handle = m.xHandle.replace(/^@/, "").toLowerCase();
    let [u] = await db.select().from(usersTable).where(eq(usersTable.xHandle, handle));
    if (!u) {
      [u] = await db
        .insert(usersTable)
        .values({ xHandle: handle, displayName: m.displayName })
        .returning();
    }
    if (u) memberUsers.push({ input: m, user: u });
  }

  // Launch on Bags (mocked)
  const launch = await launchGroupCoin({
    name: parsed.data.name,
    ticker: tickerNorm,
    description: parsed.data.description,
    imageUrl: parsed.data.imageUrl ?? null,
    splits: memberUsers.map((m) => ({
      recipient: m.user.xHandle,
      basisPoints: m.input.basisPoints,
    })),
  });

  const initialPrice = 0.0001 + Math.random() * 0.001;
  const initialMcap = initialPrice * 1_000_000_000;

  const [group] = await db
    .insert(groupsTable)
    .values({
      name: parsed.data.name,
      ticker: tickerNorm,
      description: parsed.data.description,
      imageUrl: parsed.data.imageUrl ?? null,
      tokenMint: launch.tokenMint,
      feeShareConfig: launch.feeShareConfig,
      bagsRequestId: launch.bagsRequestId,
      status: "live",
      createdById: userId,
      priceUsd: initialPrice,
      marketCapUsd: initialMcap,
      volume24hUsd: 0,
      lifetimeFeesUsd: 0,
      holderCount: memberUsers.length,
    })
    .returning();
  if (!group) {
    res.status(500).json({ error: "Failed to create group" });
    return;
  }

  for (const m of memberUsers) {
    await db.insert(groupMembersTable).values({
      groupId: group.id,
      userId: m.user.id,
      role: m.user.id === userId ? "admin" : "member",
      basisPoints: m.input.basisPoints,
    });
  }

  await recordFeedEvent({
    kind: "launch",
    groupId: group.id,
    actorId: userId,
    summary: `Launched $${tickerNorm} on Bags with ${memberUsers.length} founders`,
    amountUsd: initialMcap,
  });

  res.status(201).json(serializeGroup(group, memberUsers.length));
});

router.patch("/groups/:id", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = PatchGroupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, id));
  if (!group) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const [admin] = await db
    .select()
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, id),
        eq(groupMembersTable.userId, userId),
        eq(groupMembersTable.role, "admin"),
      ),
    );
  if (!admin && group.createdById !== userId) {
    res.status(403).json({ error: "Only group admins can edit" });
    return;
  }
  const patch: Partial<typeof groupsTable.$inferInsert> = {};
  if (parsed.data.imageUrl !== undefined) patch.imageUrl = parsed.data.imageUrl;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(groupMembersTable)
    .where(eq(groupMembersTable.groupId, id));
  const memberCount = Number(count);
  if (Object.keys(patch).length === 0) {
    res.json(serializeGroup(group, memberCount));
    return;
  }
  const [updated] = await db
    .update(groupsTable)
    .set(patch)
    .where(eq(groupsTable.id, id))
    .returning();
  if (!updated) {
    res.status(500).json({ error: "Failed to update" });
    return;
  }
  res.json(serializeGroup(updated, memberCount));
});

router.get("/groups/:id", async (req, res): Promise<void> => {
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, id));
  if (!group) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  // Periodic reconciliation: if the viewer has a wallet and live mode is on,
  // refresh their on-chain holder status (TTL-throttled) so the membership row
  // reflects reality without spamming the RPC on every request.
  const viewerId = req.session.userId;
  if (viewerId) {
    const [viewer] = await db.select().from(usersTable).where(eq(usersTable.id, viewerId));
    if (viewer) {
      await reconcileIfStale(group, viewer);
    }
  }

  const memberRows = await db
    .select({ m: groupMembersTable, u: usersTable })
    .from(groupMembersTable)
    .innerJoin(usersTable, eq(groupMembersTable.userId, usersTable.id))
    .where(eq(groupMembersTable.groupId, id));

  const scores = await computeWeeklyScores(id, startOfWeek());
  const scoreByUser = new Map(scores.map((s) => [s.userId, s.score]));

  const members = memberRows.map((r) =>
    serializeMember(r.m, r.u, scoreByUser.get(r.u.id) ?? 0),
  );

  const recentRows = await db
    .select({ m: messagesTable, u: usersTable })
    .from(messagesTable)
    .innerJoin(usersTable, eq(messagesTable.userId, usersTable.id))
    .where(eq(messagesTable.groupId, id))
    .orderBy(desc(messagesTable.createdAt))
    .limit(50);
  const recentMessages = recentRows
    .reverse()
    .filter((r) => !r.m.deletedAt)
    .map((r) => serializeMessage(r.m, r.u));

  const userId = req.session.userId;
  const isMember =
    !!userId && memberRows.some((r) => r.u.id === userId);

  // Token-gate: hide message bodies from non-holders, but keep author + time
  // metadata so the preview pane can show recent activity and active count.
  const safeMessages = isMember
    ? recentMessages
    : recentMessages.map((m) => ({ ...m, content: null }));

  res.json({
    ...serializeGroup(group, memberRows.length),
    members,
    recentMessages: safeMessages,
    isMember,
    previewLocked: !isMember,
    messageCount: recentMessages.length,
  });
});

export default router;
