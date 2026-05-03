import { and, eq, lte, isNotNull, or, isNull } from "drizzle-orm";
import {
  db,
  groupsTable,
  groupMembersTable,
  usersTable,
  rebalancesTable,
  type GroupRow,
} from "@workspace/db";
import { computeWeeklyScores, projectBasisPoints, startOfWeek } from "./activity";
import { rebalanceFeeShare, BAGS_CONFIG } from "./bags";
import { recordFeedEvent } from "./feed";
import { broadcastToGroup } from "./ws";
import { createNotification } from "./notifications";
import { logger } from "./logger";

function fmtBpsDelta(prev: number, next: number): string {
  const delta = next - prev;
  const sign = delta > 0 ? "+" : "";
  return `${sign}${(delta / 100).toFixed(2)}%`;
}

export interface RebalanceChange {
  userId: number;
  xHandle: string;
  previousBps: number;
  newBps: number;
}

export interface RebalanceResult {
  groupId: number;
  txSignature: string;
  bagsRequestId: string;
  appliedAt: string;
  changes: RebalanceChange[];
}

/**
 * Run a fee-share rebalance for a single group: compute new splits from this
 * week's activity, push them to Bags, persist the change, and broadcast.
 *
 * Used by the manual admin route AND by the weekly cron.
 */
export async function runGroupRebalance(
  group: GroupRow,
  triggeredByUserId: number | null,
): Promise<RebalanceResult> {
  const actorId = triggeredByUserId ?? group.createdById;
  const groupId = group.id;
  const ws = startOfWeek();

  const memberRows = await db
    .select({ m: groupMembersTable, u: usersTable })
    .from(groupMembersTable)
    .innerJoin(usersTable, eq(groupMembersTable.userId, usersTable.id))
    .where(eq(groupMembersTable.groupId, groupId));

  const scores = await computeWeeklyScores(groupId, ws);
  const currentByUser = new Map<number, number>();
  for (const r of memberRows) currentByUser.set(r.u.id, r.m.basisPoints);
  const projected = projectBasisPoints(scores, currentByUser, BAGS_CONFIG.protocolBps);

  const changes: RebalanceChange[] = memberRows.map((r) => {
    const previousBps = r.m.basisPoints;
    const newBps = projected.get(r.u.id) ?? previousBps;
    return {
      userId: r.u.id,
      xHandle: r.u.xHandle,
      previousBps,
      newBps,
    };
  });

  const bagsResult = await rebalanceFeeShare({
    feeShareConfig: group.feeShareConfig ?? "",
    tokenMint: group.tokenMint ?? "",
    splits: changes.map((c) => ({
      recipient: c.xHandle,
      basisPoints: c.newBps,
    })),
  });

  for (const c of changes) {
    if (c.previousBps !== c.newBps) {
      await db
        .update(groupMembersTable)
        .set({ basisPoints: c.newBps })
        .where(
          and(
            eq(groupMembersTable.groupId, groupId),
            eq(groupMembersTable.userId, c.userId),
          ),
        );
    }
  }

  const appliedAt = new Date();
  await db.insert(rebalancesTable).values({
    groupId,
    txSignature: bagsResult.txSignature,
    bagsRequestId: bagsResult.bagsRequestId,
    changes,
    appliedAt,
  });
  await db
    .update(groupsTable)
    .set({ lastRebalanceAt: appliedAt })
    .where(eq(groupsTable.id, groupId));

  await recordFeedEvent({
    kind: "rebalance",
    groupId,
    actorId,
    summary: `Rebalanced $${group.ticker} fee share across ${changes.length} members`,
    amountUsd: null,
  });

  // Fan out a rebalance notification to every member, with their personal delta.
  for (const c of changes) {
    const summary =
      c.previousBps === c.newBps
        ? `Your $${group.ticker} fee share held at ${(c.newBps / 100).toFixed(2)}%`
        : `Your $${group.ticker} fee share moved ${fmtBpsDelta(c.previousBps, c.newBps)} to ${(c.newBps / 100).toFixed(2)}%`;
    await createNotification({
      userId: c.userId,
      kind: "rebalance",
      groupId,
      actorId: null,
      summary,
    });
  }

  const result: RebalanceResult = {
    groupId,
    txSignature: bagsResult.txSignature,
    bagsRequestId: bagsResult.bagsRequestId,
    appliedAt: appliedAt.toISOString(),
    changes,
  };
  broadcastToGroup(groupId, { type: "rebalance", result });
  return result;
}

const REBALANCE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
let cronTimer: NodeJS.Timeout | null = null;
let cronRunning = false;

/**
 * Find every live group whose lastRebalanceAt is older than 7 days (or null)
 * and run the admin updateFeeShare flow for each.
 */
export async function runDueRebalances(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - REBALANCE_INTERVAL_MS);
  const dueGroups = await db
    .select()
    .from(groupsTable)
    .where(
      and(
        eq(groupsTable.status, "live"),
        isNotNull(groupsTable.feeShareConfig),
        isNotNull(groupsTable.tokenMint),
        or(isNull(groupsTable.lastRebalanceAt), lte(groupsTable.lastRebalanceAt, cutoff)),
      ),
    );

  let count = 0;
  for (const g of dueGroups) {
    try {
      await runGroupRebalance(g, null);
      count++;
    } catch (err) {
      logger.error(
        { err, groupId: g.id, ticker: g.ticker },
        "Weekly rebalance failed for group",
      );
    }
  }
  return count;
}

/**
 * Start the weekly rebalance cron. The cron checks every minute for groups
 * whose 7-day rebalance window has elapsed; in practice each group rebalances
 * roughly once per week.
 */
export function startWeeklyRebalanceCron(): void {
  if (cronTimer) return;
  const tick = async () => {
    if (cronRunning) return;
    cronRunning = true;
    try {
      const n = await runDueRebalances();
      if (n > 0) {
        logger.info({ count: n }, "Weekly rebalance cron processed groups");
      }
    } catch (err) {
      logger.error({ err }, "Weekly rebalance cron tick failed");
    } finally {
      cronRunning = false;
    }
  };
  cronTimer = setInterval(tick, 60 * 1000);
  // Kick off shortly after boot so we don't block startup.
  setTimeout(tick, 15 * 1000);
  logger.info("Weekly rebalance cron started");
}

export function stopWeeklyRebalanceCron(): void {
  if (cronTimer) {
    clearInterval(cronTimer);
    cronTimer = null;
  }
}
