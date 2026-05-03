import { Router, type IRouter } from "express";
import { and, desc, eq, lt, sql } from "drizzle-orm";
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
import { serializeMessage, serializeTip } from "../lib/serialize";
import { sendTip } from "../lib/bags";
import { recordFeedEvent } from "../lib/feed";
import { broadcastToGroup } from "../lib/ws";
import { isGroupHolder } from "../lib/holder";

const router: IRouter = Router();

router.get("/groups/:id/messages", async (req, res): Promise<void> => {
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
  if (!(await isGroupHolder(id, userId))) {
    res
      .status(403)
      .json({ error: "You must be a holder of this group's coin to read messages" });
    return;
  }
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

  res.json(rows.reverse().map((r) => serializeMessage(r.m, r.u)));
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

  // Token-gated: must be a member
  const [member] = await db
    .select()
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, groupId),
        eq(groupMembersTable.userId, userId),
      ),
    );
  if (!member) {
    res.status(403).json({ error: "You must be a holder of this group's coin to post" });
    return;
  }

  const [msg] = await db
    .insert(messagesTable)
    .values({ groupId, userId, content: parsed.data.content })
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
  const serialized = serializeMessage(msg, user);
  broadcastToGroup(groupId, { type: "message", message: serialized });
  res.status(201).json(serialized);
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

  // Token-gated: only holders may tip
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

  // Token-gated: only holders may react
  const [reactorMember] = await db
    .select()
    .from(groupMembersTable)
    .where(and(eq(groupMembersTable.groupId, groupId), eq(groupMembersTable.userId, userId)));
  if (!reactorMember) {
    res.status(403).json({ error: "You must be a holder to react" });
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
  const serialized = serializeMessage(msg, user);
  broadcastToGroup(groupId, { type: "react", message: serialized });
  res.json(serialized);
});

export default router;
