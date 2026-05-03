import { db, notificationsTable, usersTable, groupsTable, groupMembersTable } from "@workspace/db";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { broadcastToUser } from "./ws";
import { serializeUser } from "./serialize";

type CreateInput = {
  userId: number;
  kind: "mention" | "reply" | "tip" | "rebalance" | "system";
  groupId?: number | null;
  messageId?: number | null;
  actorId?: number | null;
  summary: string;
};

export async function createNotification(input: CreateInput) {
  if (input.actorId && input.actorId === input.userId) return null;
  const [row] = await db
    .insert(notificationsTable)
    .values({
      userId: input.userId,
      kind: input.kind,
      groupId: input.groupId ?? null,
      messageId: input.messageId ?? null,
      actorId: input.actorId ?? null,
      summary: input.summary,
    })
    .returning();
  if (row) {
    broadcastToUser(input.userId, { type: "notification", notification: { id: row.id, kind: row.kind } });
  }
  return row ?? null;
}

export async function serializeNotifications(rows: Array<typeof notificationsTable.$inferSelect>) {
  if (rows.length === 0) return [];
  const actorIds = Array.from(new Set(rows.map((r) => r.actorId).filter((v): v is number => v != null)));
  const groupIds = Array.from(new Set(rows.map((r) => r.groupId).filter((v): v is number => v != null)));
  const actors = actorIds.length
    ? await db.select().from(usersTable).where(inArray(usersTable.id, actorIds))
    : [];
  const groups = groupIds.length
    ? await db.select().from(groupsTable).where(inArray(groupsTable.id, groupIds))
    : [];
  const aMap = new Map(actors.map((u) => [u.id, u]));
  const gMap = new Map(groups.map((g) => [g.id, g]));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    groupId: r.groupId,
    messageId: r.messageId,
    actor: r.actorId != null && aMap.get(r.actorId) ? serializeUser(aMap.get(r.actorId)!) : null,
    groupTicker: r.groupId != null && gMap.get(r.groupId) ? gMap.get(r.groupId)!.ticker : null,
    summary: r.summary,
    readAt: r.readAt ? r.readAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function unreadCountFor(userId: number): Promise<number> {
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(notificationsTable)
    .where(and(eq(notificationsTable.userId, userId), isNull(notificationsTable.readAt)));
  return Number(row?.c ?? 0);
}

export async function parseAndCreateMentions(opts: {
  content: string;
  groupId: number;
  groupTicker: string;
  messageId: number;
  authorId: number;
  authorHandle: string;
  skipUserIds?: Set<number>;
}): Promise<number[]> {
  const handles = Array.from(opts.content.matchAll(/@([a-zA-Z0-9_]{1,32})/g))
    .map((m) => m[1]?.toLowerCase())
    .filter((h): h is string => !!h);
  if (handles.length === 0) return [];
  const uniq = Array.from(new Set(handles));
  const users = await db.select().from(usersTable).where(inArray(usersTable.xHandle, uniq));
  if (users.length === 0) return [];
  // Restrict mention notifications to actual group members to prevent cross-group spam.
  const userIds = users.map((u) => u.id);
  const memberRows = await db
    .select({ userId: groupMembersTable.userId })
    .from(groupMembersTable)
    .where(and(eq(groupMembersTable.groupId, opts.groupId), inArray(groupMembersTable.userId, userIds)));
  const memberSet = new Set(memberRows.map((r) => r.userId));
  const ids: number[] = [];
  for (const u of users) {
    if (u.id === opts.authorId) continue;
    if (!memberSet.has(u.id)) continue;
    if (opts.skipUserIds?.has(u.id)) continue;
    ids.push(u.id);
    await createNotification({
      userId: u.id,
      kind: "mention",
      groupId: opts.groupId,
      messageId: opts.messageId,
      actorId: opts.authorId,
      summary: `@${opts.authorHandle} mentioned you in $${opts.groupTicker}`,
    });
  }
  return ids;
}
