import { and, eq } from "drizzle-orm";
import {
  db,
  groupMembersTable,
  groupsTable,
  usersTable,
  type GroupRow,
  type UserRow,
} from "@workspace/db";
import { BAGS_CONFIG } from "./bags";
import { liveGetSplBalance } from "./bags-live";
import { logger } from "./logger";

/**
 * Demo-mode holder check: returns true iff a group_members row exists. In live
 * mode we still trust the row, but reconciliation (below) keeps it honest by
 * cross-checking the on-chain SPL balance.
 */
export async function isGroupHolder(
  groupId: number,
  userId: number,
): Promise<boolean> {
  const [member] = await db
    .select({ userId: groupMembersTable.userId })
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, groupId),
        eq(groupMembersTable.userId, userId),
      ),
    );
  return Boolean(member);
}

export interface ReconcileResult {
  isHolder: boolean;
  onChainBalance: number | null;
  mode: "demo" | "live" | "no-wallet" | "no-mint";
}

/**
 * Source-of-truth holder check: when live mode + user has linked wallet + group
 * has a real token mint, fetch the on-chain SPL balance and create / remove the
 * group_members row to match. In demo mode this is a no-op that just returns
 * the row state.
 */
export async function reconcileGroupMembership(
  group: GroupRow,
  user: UserRow,
): Promise<ReconcileResult> {
  const hasMint = !!group.tokenMint && group.tokenMint.length >= 32;
  const hasWallet = !!user.walletAddress;
  const live = BAGS_CONFIG.liveMode && hasMint && hasWallet;

  if (!live) {
    const isHolder = await isGroupHolder(group.id, user.id);
    return {
      isHolder,
      onChainBalance: null,
      mode: !BAGS_CONFIG.liveMode
        ? "demo"
        : !hasWallet
        ? "no-wallet"
        : "no-mint",
    };
  }

  const balance = await liveGetSplBalance(user.walletAddress!, group.tokenMint!);
  const [existing] = await db
    .select()
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, group.id),
        eq(groupMembersTable.userId, user.id),
      ),
    );

  if (balance > 0 && !existing) {
    try {
      await db.insert(groupMembersTable).values({
        groupId: group.id,
        userId: user.id,
        role: "member",
        basisPoints: 0,
        lifetimeFeesUsd: 0,
      });
    } catch (err) {
      logger.warn({ err }, "reconcile insert race");
    }
  } else if (balance <= 0 && existing && existing.role !== "admin") {
    await db
      .delete(groupMembersTable)
      .where(
        and(
          eq(groupMembersTable.groupId, group.id),
          eq(groupMembersTable.userId, user.id),
        ),
      );
  }

  return { isHolder: balance > 0, onChainBalance: balance, mode: "live" };
}

/**
 * Periodic-ish reconciliation: cheap in-memory TTL so a hot room doesn't hammer
 * the RPC, but on-chain balance changes still propagate within RECONCILE_TTL_MS
 * for active viewers. Use this anywhere a request reads holder state for the
 * current viewer (e.g. GET /groups/:id, message reads). Manual SYNC and
 * buy/sell confirm bypass the cache via reconcileGroupMembership directly.
 */
const RECONCILE_TTL_MS = 30_000;
const lastReconciledAt = new Map<string, number>();

export async function reconcileIfStale(
  group: GroupRow,
  user: UserRow,
): Promise<ReconcileResult | null> {
  if (!BAGS_CONFIG.liveMode || !group.tokenMint || !user.walletAddress) {
    return null;
  }
  const key = `${group.id}:${user.id}`;
  const last = lastReconciledAt.get(key) ?? 0;
  if (Date.now() - last < RECONCILE_TTL_MS) return null;
  lastReconciledAt.set(key, Date.now());
  try {
    return await reconcileGroupMembership(group, user);
  } catch (err) {
    logger.warn({ err, groupId: group.id, userId: user.id }, "reconcile (stale) failed");
    return null;
  }
}

export async function loadGroupAndUser(
  groupId: number,
  userId: number,
): Promise<{ group: GroupRow; user: UserRow } | null> {
  const [group] = await db
    .select()
    .from(groupsTable)
    .where(eq(groupsTable.id, groupId));
  if (!group) return null;
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  if (!user) return null;
  return { group, user };
}
