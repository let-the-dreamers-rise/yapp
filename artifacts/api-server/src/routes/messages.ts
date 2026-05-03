import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import {
  db,
  groupsTable,
  groupMembersTable,
  messagesTable,
  reactionsTable,
  tipsTable,
  usersTable,
} from "@workspace/db";
import {
  PostMessageBody,
  TipMessageBody,
  ReactToMessageBody,
  ListGroupMessagesQueryParams,
} from "@workspace/api-zod";
import { serializeMessage, serializeTip, serializeUser } from "../lib/serialize";
import { sendTip } from "../lib/bags";
import { recordFeedEvent } from "../lib/feed";
import { broadcastToGroup } from "../lib/ws";
import { isGroupHolder } from "../lib/holder";
import { createNotification, parseAndCreateMentions } from "../lib/notifications";
import { extractFirstUrl, getLinkPreview } from "../lib/linkPreview";

const router: IRouter = Router();

const EDIT_WINDOW_MS = 15 * 60 * 1000;

async function attachLinkPreviews<T extends { id: number; content: string | null }>(
  items: T[],
): Promise<(T & { linkPreview: Awaited<ReturnType<typeof getLinkPreview>> })[]> {
  return Promise.all(
    items.map(async (m) => {
      const url = extractFirstUrl(m.content);
      const linkPreview = url ? await getLinkPreview(url) : null;
      return { ...m, linkPreview };
    }),
  );
}

async function hydrateMessages(rows: { m: typeof messagesTable.$inferSelect; u: typeof usersTable.$inferSelect }[]) {
  if (rows.length === 0) return [];
  // Build parent + mention user maps
  const parentIds = Array.from(new Set(rows.map((r) => r.m.parentId).filter((v): v is number => v != null)));
  const mentionIds = Array.from(
    new Set(rows.flatMap((r) => (Array.isArray(r.m.mentionedUserIds) ? r.m.mentionedUserIds : []))),
  );
  const parentMessages = parentIds.length
    ? await db.select().from(messagesTable).where(inArray(messagesTable.id, parentIds))
    : [];
  const allUserIds = Array.from(
    new Set([
      ...mentionIds,
      ...parentMessages.map((m) => m.userId),
    ]),
  );
  const extraUsers = allUserIds.length
    ? await db.select().from(usersTable).where(inArray(usersTable.id, allUserIds))
    : [];
  const userMap = new Map([...extraUsers, ...rows.map((r) => r.u)].map((u) => [u.id, u]));
  const parentMap = new Map(parentMessages.map((m) => [m.id, m]));

  return rows.map((r) => {
    const base = serializeMessage(r.m, r.u);
    const parent = r.m.parentId != null ? parentMap.get(r.m.parentId) : undefined;
    const parentUser = parent ? userMap.get(parent.userId) : undefined;
    return {
      ...base,
      parent:
        parent && parentUser
          ? {
              id: parent.id,
              user: serializeUser(parentUser),
              content: parent.deletedAt ? null : parent.content.slice(0, 200),
              deletedAt: parent.deletedAt ? parent.deletedAt.toISOString() : null,
            }
          : null,
      mentions: (Array.isArray(r.m.mentionedUserIds) ? r.m.mentionedUserIds : [])
        .map((id) => userMap.get(id))
        .filter((u): u is typeof usersTable.$inferSelect => !!u)
        .map(serializeUser),
    };
  });
}

function stripGatedFields<
  T extends {
    content: string | null;
    imageUrl: string | null;
    parent: { id: number; content: string | null } | null;
    mentions?: unknown[];
  },
>(m: T): T & { linkPreview: null; mentions: never[] } {
  return {
    ...m,
    content: null,
    imageUrl: null,
    linkPreview: null,
    mentions: [],
    // Preserve parent author + id so reply chips render for non-holders;
    // only the parent body content is gated.
    parent: m.parent ? { ...m.parent, content: null } : null,
  } as T & { linkPreview: null; mentions: never[] };
}

router.get("/groups/:id/messages", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const isHolder = !!userId && (await isGroupHolder(id, userId));
  const parsed = ListGroupMessagesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const limit = parsed.data.limit ?? 50;
  const before = parsed.data.before;

  const where = before
    ? and(eq(messagesTable.groupId, id), lt(messagesTable.id, before))
    : eq(messagesTable.groupId, id);

  const rows = await db
    .select({ m: messagesTable, u: usersTable })
    .from(messagesTable)
    .innerJoin(usersTable, eq(messagesTable.userId, usersTable.id))
    .where(where)
    .orderBy(desc(messagesTable.createdAt))
    .limit(limit);

  const hydrated = await hydrateMessages(rows.reverse());
  const withPreviews = await attachLinkPreviews(hydrated);
  res.json(isHolder ? withPreviews : withPreviews.map(stripGatedFields));
});

router.get("/groups/:id/messages/search", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const groupId = Number(idRaw);
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const isHolder = !!userId && (await isGroupHolder(groupId, userId));
  if (!isHolder) {
    res.status(403).json({ error: "You must hold this group's coin to search messages" });
    return;
  }
  const qRaw = req.query["q"];
  const q = typeof qRaw === "string" ? qRaw.trim() : "";
  if (!q) {
    res.json([]);
    return;
  }
  const limitRaw = Number(req.query["limit"] ?? 30);
  const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? limitRaw : 30));
  const like = `%${q.replace(/[%_]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select({ m: messagesTable, u: usersTable })
    .from(messagesTable)
    .innerJoin(usersTable, eq(messagesTable.userId, usersTable.id))
    .where(
      and(
        eq(messagesTable.groupId, groupId),
        sql`${messagesTable.deletedAt} is null`,
        sql`${messagesTable.content} ilike ${like}`,
      ),
    )
    .orderBy(desc(messagesTable.createdAt))
    .limit(limit);
  const hydrated = await hydrateMessages(rows.reverse());
  res.json(await attachLinkPreviews(hydrated));
});

router.post("/groups/:id/messages", async (req, res): Promise<void> => {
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
  const parsed = PostMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, groupId));
  if (!group) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  // Token-gated: must be a member
  const [member] = await db
    .select()
    .from(groupMembersTable)
    .where(and(eq(groupMembersTable.groupId, groupId), eq(groupMembersTable.userId, userId)));
  if (!member) {
    res.status(403).json({ error: "You must be a holder of this group's coin to post" });
    return;
  }

  // Validate parent (must be in same group, not deleted)
  let parentRow: typeof messagesTable.$inferSelect | undefined;
  if (parsed.data.parentId != null) {
    const [p] = await db
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.id, parsed.data.parentId));
    if (!p || p.groupId !== groupId || p.deletedAt) {
      res.status(400).json({ error: "Invalid parent" });
      return;
    }
    parentRow = p;
  }

  const [msg] = await db
    .insert(messagesTable)
    .values({
      groupId,
      userId,
      content: parsed.data.content,
      parentId: parsed.data.parentId ?? null,
      imageUrl: parsed.data.imageUrl ?? null,
    })
    .returning();
  if (!msg) {
    res.status(500).json({ error: "Failed to post" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user) {
    res.status(500).json({ error: "User missing" });
    return;
  }

  // Parse mentions and create notifications
  const mentionedIds = await parseAndCreateMentions({
    content: parsed.data.content,
    groupId,
    groupTicker: group.ticker,
    messageId: msg.id,
    authorId: userId,
    authorHandle: user.xHandle,
  });
  if (mentionedIds.length) {
    const [updated] = await db
      .update(messagesTable)
      .set({ mentionedUserIds: mentionedIds })
      .where(eq(messagesTable.id, msg.id))
      .returning();
    if (updated) Object.assign(msg, updated);
  }

  // Reply notification
  if (parentRow && parentRow.userId !== userId) {
    await createNotification({
      userId: parentRow.userId,
      kind: "reply",
      groupId,
      messageId: msg.id,
      actorId: userId,
      summary: `@${user.xHandle} replied to you in $${group.ticker}`,
    });
  }

  const [hydrated] = await hydrateMessages([{ m: msg, u: user }]);
  const [withPreview] = await attachLinkPreviews([hydrated!]);
  broadcastToGroup(groupId, { type: "message", message: withPreview });
  res.status(201).json(withPreview);
});

router.patch("/messages/:messageId", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const midRaw = Array.isArray(req.params.messageId) ? req.params.messageId[0] : req.params.messageId;
  const messageId = Number(midRaw);
  if (!Number.isFinite(messageId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = PostMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, messageId));
  if (!msg) {
    res.status(404).json({ error: "Message not found" });
    return;
  }
  if (msg.userId !== userId) {
    res.status(403).json({ error: "Not your message" });
    return;
  }
  if (msg.deletedAt) {
    res.status(400).json({ error: "Cannot edit a deleted message" });
    return;
  }
  if (Date.now() - msg.createdAt.getTime() > EDIT_WINDOW_MS) {
    res.status(403).json({ error: "Edit window expired (15 minutes)" });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user) {
    res.status(500).json({ error: "User missing" });
    return;
  }
  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, msg.groupId));
  // Recompute mentions from the new content. Only fire notifications for
  // newly-added handles (skip ones already notified). Stale mentions removed
  // from the content are dropped from mentionedUserIds so downstream consumers
  // don't see ghost references.
  const prevMentions = new Set(Array.isArray(msg.mentionedUserIds) ? msg.mentionedUserIds : []);
  const freshMentionIds = group
    ? await parseAndCreateMentions({
        content: parsed.data.content,
        groupId: msg.groupId,
        groupTicker: group.ticker,
        messageId,
        authorId: userId,
        authorHandle: user.xHandle,
        skipUserIds: prevMentions,
      })
    : [];
  // Re-derive the full current mention set (no notifications) so removals stick.
  const handleSet = new Set(
    Array.from(parsed.data.content.matchAll(/@([a-zA-Z0-9_]{1,32})/g))
      .map((mm) => mm[1]?.toLowerCase())
      .filter((h): h is string => !!h),
  );
  const currentMentionUsers = handleSet.size
    ? await db.select().from(usersTable).where(inArray(usersTable.xHandle, Array.from(handleSet)))
    : [];
  const candidateIds = currentMentionUsers
    .filter((u) => u.id !== userId)
    .map((u) => u.id);
  // Mentions are group-scoped: only retain handles that belong to a member.
  const memberFilterRows = candidateIds.length
    ? await db
        .select({ userId: groupMembersTable.userId })
        .from(groupMembersTable)
        .where(and(eq(groupMembersTable.groupId, msg.groupId), inArray(groupMembersTable.userId, candidateIds)))
    : [];
  const memberSet = new Set(memberFilterRows.map((r) => r.userId));
  const currentMentionIds = candidateIds.filter((id) => memberSet.has(id));
  const mergedMentionIds = Array.from(new Set([...currentMentionIds, ...freshMentionIds]));
  const [updated] = await db
    .update(messagesTable)
    .set({
      content: parsed.data.content,
      imageUrl: parsed.data.imageUrl ?? msg.imageUrl,
      mentionedUserIds: mergedMentionIds,
      editedAt: new Date(),
    })
    .where(eq(messagesTable.id, messageId))
    .returning();
  if (!updated) {
    res.status(500).json({ error: "Failed to edit" });
    return;
  }
  const [hydrated] = await hydrateMessages([{ m: updated, u: user }]);
  const [withPreview] = await attachLinkPreviews([hydrated!]);
  broadcastToGroup(updated.groupId, { type: "message", message: withPreview });
  res.json(withPreview);
});

router.delete("/messages/:messageId", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const midRaw = Array.isArray(req.params.messageId) ? req.params.messageId[0] : req.params.messageId;
  const messageId = Number(midRaw);
  if (!Number.isFinite(messageId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, messageId));
  if (!msg) {
    res.status(204).end();
    return;
  }
  if (msg.userId !== userId) {
    res.status(403).json({ error: "Not your message" });
    return;
  }
  await db
    .update(messagesTable)
    .set({ deletedAt: new Date(), content: "[deleted]", imageUrl: null })
    .where(eq(messagesTable.id, messageId));
  broadcastToGroup(msg.groupId, { type: "message-deleted", messageId });
  res.status(204).end();
});

router.post("/groups/:id/messages/:messageId/tip", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const midRaw = Array.isArray(req.params.messageId) ? req.params.messageId[0] : req.params.messageId;
  const groupId = Number(idRaw);
  const messageId = Number(midRaw);
  if (!Number.isFinite(groupId) || !Number.isFinite(messageId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = TipMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, groupId));
  if (!group) {
    res.status(404).json({ error: "Group not found" });
    return;
  }
  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, messageId));
  if (!msg || msg.groupId !== groupId) {
    res.status(404).json({ error: "Message not found" });
    return;
  }

  const [tipperMember] = await db
    .select()
    .from(groupMembersTable)
    .where(and(eq(groupMembersTable.groupId, groupId), eq(groupMembersTable.userId, userId)));
  if (!tipperMember) {
    res.status(403).json({ error: `You must hold $${group.ticker} to tip` });
    return;
  }

  const tipResult = await sendTip(
    {
      tokenMint: group.tokenMint ?? "",
      fromUserId: userId,
      toUserId: msg.userId,
      amountTokens: parsed.data.amountTokens,
    },
    group.priceUsd,
  );

  const [tip] = await db
    .insert(tipsTable)
    .values({
      groupId,
      messageId,
      fromUserId: userId,
      toUserId: msg.userId,
      amountTokens: parsed.data.amountTokens,
      amountUsd: tipResult.amountUsd,
      txSignature: tipResult.txSignature,
    })
    .returning();
  if (!tip) {
    res.status(500).json({ error: "Failed to record tip" });
    return;
  }

  await db
    .update(messagesTable)
    .set({ tipTotalUsd: sql`${messagesTable.tipTotalUsd} + ${tipResult.amountUsd}` })
    .where(eq(messagesTable.id, messageId));

  const [fromUser] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!fromUser) {
    res.status(500).json({ error: "Tipper missing" });
    return;
  }

  await recordFeedEvent({
    kind: "tip",
    groupId,
    actorId: userId,
    summary: `${fromUser.displayName} tipped ${parsed.data.amountTokens.toFixed(2)} $${group.ticker}`,
    amountUsd: tipResult.amountUsd,
  });

  await createNotification({
    userId: msg.userId,
    kind: "tip",
    groupId,
    messageId,
    actorId: userId,
    summary: `@${fromUser.xHandle} tipped you $${tipResult.amountUsd.toFixed(2)} in $${group.ticker}`,
  });

  const serialized = serializeTip(tip, fromUser);
  broadcastToGroup(groupId, { type: "tip", tip: serialized, messageId });
  res.json(serialized);
});

router.post("/groups/:id/messages/:messageId/react", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const midRaw = Array.isArray(req.params.messageId) ? req.params.messageId[0] : req.params.messageId;
  const groupId = Number(idRaw);
  const messageId = Number(midRaw);
  if (!Number.isFinite(groupId) || !Number.isFinite(messageId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = ReactToMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [reactorMember] = await db
    .select()
    .from(groupMembersTable)
    .where(and(eq(groupMembersTable.groupId, groupId), eq(groupMembersTable.userId, userId)));
  if (!reactorMember) {
    res.status(403).json({ error: "You must be a holder to react" });
    return;
  }

  // Verify the message actually belongs to this group (prevents cross-group leak via :messageId).
  const [targetMsg] = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.id, messageId));
  if (!targetMsg || targetMsg.groupId !== groupId || targetMsg.deletedAt) {
    res.status(404).json({ error: "Message not found" });
    return;
  }

  await db
    .insert(reactionsTable)
    .values({ messageId, userId, emoji: parsed.data.emoji })
    .onConflictDoNothing();

  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(reactionsTable)
    .where(eq(reactionsTable.messageId, messageId));

  await db
    .update(messagesTable)
    .set({ reactionCount: Number(count) })
    .where(eq(messagesTable.id, messageId));

  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, messageId));
  if (!msg) {
    res.status(404).json({ error: "Message not found" });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, msg.userId));
  if (!user) {
    res.status(500).json({ error: "User missing" });
    return;
  }
  const [hydrated] = await hydrateMessages([{ m: msg, u: user }]);
  const [withPreview] = await attachLinkPreviews([hydrated!]);
  broadcastToGroup(groupId, { type: "react", message: withPreview });
  res.json(withPreview);
});

export default router;
