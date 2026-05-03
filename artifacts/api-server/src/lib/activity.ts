import { and, eq, gte, sql } from "drizzle-orm";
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

// Scoring formula — kept simple and explainable in the UI:
//   messageScore   = sqrt(messages) * 5         (anti-spam: 10 msgs = ~16, 100 msgs = ~50)
//   reactionScore  = distinctReactors * 1.0     (cannot self-react via distinct users)
//   tipScore       = tipsReceivedUsd * 2.0      (real economic signal weighted highest)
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
  const msgRows = await db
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
    .groupBy(messagesTable.userId);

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

  // Count DISTINCT reactors per message author — prevents one fan from inflating score.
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
      row = {
        userId: id,
        messages: 0,
        tipsReceivedUsd: 0,
        reactionsReceived: 0,
        score: 0,
      };
      map.set(id, row);
    }
    return row;
  };

  for (const r of msgRows) ensure(r.userId).messages = Number(r.count);
  for (const r of tipRows) ensure(r.userId).tipsReceivedUsd = Number(r.total);
  for (const r of reactionRows) ensure(r.userId).reactionsReceived = Number(r.count);

  // ensure all current members appear (zero score baseline)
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
