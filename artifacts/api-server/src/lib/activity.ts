import { and, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  groupMembersTable,
  messagesTable,
  reactionsTable,
  tipsTable,
} from "@workspace/db";

export function startOfWeek(d: Date = new Date()): Date {
  const out = new Date(d);
  out.setUTCHours(0, 0, 0, 0);
  const day = out.getUTCDay();
  const diff = (day + 6) % 7;
  out.setUTCDate(out.getUTCDate() - diff);
  return out;
}

export function nextWeek(d: Date = new Date()): Date {
  const s = startOfWeek(d);
  s.setUTCDate(s.getUTCDate() + 7);
  return s;
}

export interface ActivityScore {
  userId: number;
  messages: number;
  tipsReceivedUsd: number;
  reactionsReceived: number;
  score: number;
}

// Anti-spam cap: only the first MESSAGES_PER_HOUR_CAP messages per user per
// hour count toward score. Then sqrt(N) further dampens linear farming.
export const MESSAGES_PER_HOUR_CAP = 10;

export const SCORE_WEIGHTS = {
  messageMultiplier: 5,
  reactionMultiplier: 1.0,
  tipMultiplier: 2.0,
} as const;

export function computeUserScore(parts: {
  messages: number;
  reactionsReceived: number;
  tipsReceivedUsd: number;
}): number {
  const msg = Math.sqrt(Math.max(0, parts.messages)) * SCORE_WEIGHTS.messageMultiplier;
  const rx = parts.reactionsReceived * SCORE_WEIGHTS.reactionMultiplier;
  const tips = parts.tipsReceivedUsd * SCORE_WEIGHTS.tipMultiplier;
  return Math.round((msg + rx + tips) * 100) / 100;
}

export async function computeWeeklyScores(
  groupId: number,
  weekStart: Date,
): Promise<ActivityScore[]> {
  // Per-hour message counts so we can cap each hour's contribution.
  const hourlyRows = await db
    .select({
      userId: messagesTable.userId,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(
      and(
        eq(messagesTable.groupId, groupId),
        gte(messagesTable.createdAt, weekStart),
      ),
    )
    .groupBy(
      messagesTable.userId,
      sql`date_trunc('hour', ${messagesTable.createdAt})`,
    );

  const cappedMsgByUser = new Map<number, number>();
  for (const r of hourlyRows) {
    const capped = Math.min(Number(r.count), MESSAGES_PER_HOUR_CAP);
    cappedMsgByUser.set(r.userId, (cappedMsgByUser.get(r.userId) ?? 0) + capped);
  }

  const tipRows = await db
    .select({
      userId: tipsTable.toUserId,
      total: sql<number>`coalesce(sum(${tipsTable.amountUsd}),0)::float`,
    })
    .from(tipsTable)
    .where(
      and(
        eq(tipsTable.groupId, groupId),
        gte(tipsTable.createdAt, weekStart),
      ),
    )
    .groupBy(tipsTable.toUserId);

  const reactionRows = await db
    .select({
      userId: messagesTable.userId,
      count: sql<number>`count(distinct ${reactionsTable.userId})::int`,
    })
    .from(reactionsTable)
    .innerJoin(messagesTable, eq(reactionsTable.messageId, messagesTable.id))
    .where(
      and(
        eq(messagesTable.groupId, groupId),
        gte(reactionsTable.createdAt, weekStart),
      ),
    )
    .groupBy(messagesTable.userId);

  const map = new Map<number, ActivityScore>();
  const ensure = (id: number) => {
    let row = map.get(id);
    if (!row) {
      row = { userId: id, messages: 0, tipsReceivedUsd: 0, reactionsReceived: 0, score: 0 };
      map.set(id, row);
    }
    return row;
  };

  for (const [userId, n] of cappedMsgByUser) ensure(userId).messages = n;
  for (const r of tipRows) ensure(r.userId).tipsReceivedUsd = Number(r.total);
  for (const r of reactionRows) ensure(r.userId).reactionsReceived = Number(r.count);

  const members = await db
    .select({ userId: groupMembersTable.userId })
    .from(groupMembersTable)
    .where(eq(groupMembersTable.groupId, groupId));
  for (const m of members) ensure(m.userId);

  for (const row of map.values()) {
    row.score = computeUserScore({
      messages: row.messages,
      reactionsReceived: row.reactionsReceived,
      tipsReceivedUsd: row.tipsReceivedUsd,
    });
  }

  return [...map.values()];
}

// Batched version: computes weekly scores for many groups in 4 queries total
// instead of 4 per group. Returns Map<groupId, ActivityScore[]>.
export async function computeWeeklyScoresMany(
  groupIds: number[],
  weekStart: Date,
): Promise<Map<number, ActivityScore[]>> {
  const out = new Map<number, ActivityScore[]>();
  if (groupIds.length === 0) return out;

  const hourlyRows = await db
    .select({
      groupId: messagesTable.groupId,
      userId: messagesTable.userId,
      count: sql<number>`count(*)::int`,
    })
    .from(messagesTable)
    .where(
      and(
        inArray(messagesTable.groupId, groupIds),
        gte(messagesTable.createdAt, weekStart),
      ),
    )
    .groupBy(
      messagesTable.groupId,
      messagesTable.userId,
      sql`date_trunc('hour', ${messagesTable.createdAt})`,
    );

  const tipRows = await db
    .select({
      groupId: tipsTable.groupId,
      userId: tipsTable.toUserId,
      total: sql<number>`coalesce(sum(${tipsTable.amountUsd}),0)::float`,
    })
    .from(tipsTable)
    .where(
      and(
        inArray(tipsTable.groupId, groupIds),
        gte(tipsTable.createdAt, weekStart),
      ),
    )
    .groupBy(tipsTable.groupId, tipsTable.toUserId);

  const reactionRows = await db
    .select({
      groupId: messagesTable.groupId,
      userId: messagesTable.userId,
      count: sql<number>`count(distinct ${reactionsTable.userId})::int`,
    })
    .from(reactionsTable)
    .innerJoin(messagesTable, eq(reactionsTable.messageId, messagesTable.id))
    .where(
      and(
        inArray(messagesTable.groupId, groupIds),
        gte(reactionsTable.createdAt, weekStart),
      ),
    )
    .groupBy(messagesTable.groupId, messagesTable.userId);

  const memberRows = await db
    .select({
      groupId: groupMembersTable.groupId,
      userId: groupMembersTable.userId,
    })
    .from(groupMembersTable)
    .where(inArray(groupMembersTable.groupId, groupIds));

  for (const gid of groupIds) out.set(gid, []);
  const ensureMap = new Map<string, ActivityScore>();
  const ensure = (groupId: number, userId: number): ActivityScore => {
    const k = `${groupId}:${userId}`;
    let row = ensureMap.get(k);
    if (!row) {
      row = { userId, messages: 0, tipsReceivedUsd: 0, reactionsReceived: 0, score: 0 };
      ensureMap.set(k, row);
      out.get(groupId)!.push(row);
    }
    return row;
  };

  // Apply per-hour cap inline.
  for (const r of hourlyRows) {
    const capped = Math.min(Number(r.count), MESSAGES_PER_HOUR_CAP);
    ensure(r.groupId, r.userId).messages += capped;
  }
  for (const r of tipRows) ensure(r.groupId, r.userId).tipsReceivedUsd = Number(r.total);
  for (const r of reactionRows) ensure(r.groupId, r.userId).reactionsReceived = Number(r.count);
  for (const m of memberRows) ensure(m.groupId, m.userId);

  for (const arr of out.values()) {
    for (const row of arr) {
      row.score = computeUserScore({
        messages: row.messages,
        reactionsReceived: row.reactionsReceived,
        tipsReceivedUsd: row.tipsReceivedUsd,
      });
    }
  }
  return out;
}

export function projectBasisPoints(
  scores: ActivityScore[],
  currentByUser: Map<number, number>,
  protocolBps: number,
): Map<number, number> {
  const memberBudget = 10000 - protocolBps;
  const totalScore = scores.reduce((s, x) => s + x.score, 0);
  const out = new Map<number, number>();

  if (totalScore <= 0) {
    const ids = [...currentByUser.keys()];
    if (ids.length === 0) return out;
    const each = Math.floor(memberBudget / ids.length);
    let leftover = memberBudget - each * ids.length;
    for (const id of ids) {
      out.set(id, each + (leftover-- > 0 ? 1 : 0));
    }
    return out;
  }

  const activityShare = 0.7;
  const carryShare = 0.3;
  const sumCurrent =
    [...currentByUser.values()].reduce((s, x) => s + x, 0) || 1;

  let totalAssigned = 0;
  const raw = new Map<number, number>();
  for (const id of currentByUser.keys()) {
    const s = scores.find((x) => x.userId === id)?.score ?? 0;
    const activityFrac = s / totalScore;
    const carryFrac = (currentByUser.get(id) ?? 0) / sumCurrent;
    const frac = activityShare * activityFrac + carryShare * carryFrac;
    const v = Math.max(50, Math.floor(frac * memberBudget));
    raw.set(id, v);
    totalAssigned += v;
  }

  const ids = [...raw.keys()];
  if (totalAssigned !== memberBudget && ids.length > 0) {
    const ratio = memberBudget / totalAssigned;
    let assigned = 0;
    for (const id of ids) {
      const v = Math.max(50, Math.floor((raw.get(id) ?? 0) * ratio));
      out.set(id, v);
      assigned += v;
    }
    let diff = memberBudget - assigned;
    let i = 0;
    while (diff !== 0 && ids.length > 0) {
      const id = ids[i % ids.length]!;
      const v = (out.get(id) ?? 0) + (diff > 0 ? 1 : -1);
      if (v >= 50) {
        out.set(id, v);
        diff += diff > 0 ? -1 : 1;
      }
      i++;
      if (i > ids.length * 100) break;
    }
  } else {
    for (const [id, v] of raw) out.set(id, v);
  }
  return out;
}
