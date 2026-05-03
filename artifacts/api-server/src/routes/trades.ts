import { Router, type IRouter } from "express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  groupsTable,
  groupMembersTable,
  messagesTable,
  tipsTable,
  usersTable,
} from "@workspace/db";
import { serializeMember, serializeTip } from "../lib/serialize";
import { BAGS_CONFIG } from "../lib/bags";
import {
  liveBuildBuyTx,
  liveBuildSellTx,
  liveBuildTipTx,
  liveVerifyTxSigner,
  liveVerifySplTransfer,
  getMintDecimals,
} from "../lib/bags-live";
import { reconcileGroupMembership, loadGroupAndUser } from "../lib/holder";
import { recordFeedEvent } from "../lib/feed";
import { broadcastToGroup } from "../lib/ws";
import { createNotification } from "../lib/notifications";

const router: IRouter = Router();

const BuyBuildBody = z.object({
  solAmount: z.number().positive().max(10),
  slippageBps: z.number().int().min(10).max(2000).optional(),
});
const SellBuildBody = z.object({
  tokenAmount: z.number().positive(),
  slippageBps: z.number().int().min(10).max(2000).optional(),
});
const ConfirmBody = z.object({
  txSignature: z.string().min(1).max(128),
  expectedTokens: z.number().nonnegative().optional(),
  expectedSol: z.number().nonnegative().optional(),
});
const TipBuildBody = z.object({
  amountTokens: z.number().positive(),
});
const TipConfirmBody = z.object({
  txSignature: z.string().min(1).max(128),
  amountTokens: z.number().positive(),
});

function randomBase58(len: number): string {
  const alphabet =
    "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function parseId(raw: unknown): number | null {
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(v) ? v : null;
}

router.get("/config", (_req, res): void => {
  res.json({
    bagsLiveMode: BAGS_CONFIG.liveMode,
    protocolBps: BAGS_CONFIG.protocolBps,
    partnerKey: BAGS_CONFIG.partnerKey,
  });
});

/* ───────── BUY ───────── */

router.post("/groups/:id/buy/build", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const groupId = parseId(req.params.id);
  if (groupId === null) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = BuyBuildBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const ctx = await loadGroupAndUser(groupId, userId);
  if (!ctx) {
    res.status(404).json({ error: "Group or user not found" });
    return;
  }
  const { group, user } = ctx;

  const liveCapable =
    BAGS_CONFIG.liveMode && !!user.walletAddress && !!group.tokenMint;

  if (liveCapable) {
    try {
      const lamports = Math.floor(parsed.data.solAmount * 1_000_000_000);
      const built = await liveBuildBuyTx({
        userWallet: user.walletAddress!,
        tokenMint: group.tokenMint!,
        solLamports: lamports,
        slippageBps: parsed.data.slippageBps,
      });
      res.json({
        mode: "live",
        txBase64: built.txBase64,
        expectedTokens: built.expectedOutUi,
        expectedSol: parsed.data.solAmount,
        priceImpactPct: built.priceImpactPct,
        slippageBps: built.slippageBps,
      });
    } catch (err) {
      req.log.error({ err }, "buy/build live failed");
      res
        .status(502)
        .json({ error: `Live buy failed: ${(err as Error).message}` });
    }
    return;
  }

  // Demo: estimate token amount from current price; client immediately confirms.
  const expectedTokens =
    group.priceUsd > 0
      ? (parsed.data.solAmount * 150) / group.priceUsd
      : 1_000_000;
  res.json({
    mode: "demo",
    txBase64: null,
    demoSignature: randomBase58(88),
    expectedTokens,
    expectedSol: parsed.data.solAmount,
    priceImpactPct: 0,
    slippageBps: parsed.data.slippageBps ?? 100,
    reason: !BAGS_CONFIG.liveMode
      ? "Bags live mode is OFF on this server."
      : !user.walletAddress
      ? "Link a Solana wallet to execute on-chain."
      : "This group has no real token mint yet.",
  });
});

router.post("/groups/:id/buy/confirm", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const groupId = parseId(req.params.id);
  if (groupId === null) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = ConfirmBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const ctx = await loadGroupAndUser(groupId, userId);
  if (!ctx) {
    res.status(404).json({ error: "Group or user not found" });
    return;
  }
  const { group, user } = ctx;

  const liveCapable =
    BAGS_CONFIG.liveMode && !!user.walletAddress && !!group.tokenMint;

  if (liveCapable) {
    const verified = await liveVerifyTxSigner(
      parsed.data.txSignature,
      user.walletAddress!,
    );
    if (!verified.ok) {
      res
        .status(400)
        .json({ error: verified.reason || "Transaction could not be verified." });
      return;
    }
  }

  // Reconcile membership row from on-chain balance (live) or trust-create (demo)
  const reconciled = await reconcileGroupMembership(group, user);
  if (!liveCapable && !reconciled.isHolder) {
    // Demo path: insert membership row at 0 BPS so user can chat
    await db
      .insert(groupMembersTable)
      .values({
        groupId,
        userId,
        role: "member",
        basisPoints: 0,
        lifetimeFeesUsd: 0,
      })
      .onConflictDoNothing();
  }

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
    res.status(500).json({ error: "Membership row missing after confirm" });
    return;
  }

  await recordFeedEvent({
    kind: "buy",
    groupId,
    actorId: userId,
    summary: liveCapable
      ? `${user.xHandle} bought into $${group.ticker} on-chain`
      : `${user.xHandle} joined $${group.ticker} (demo)`,
    amountUsd: parsed.data.expectedTokens
      ? parsed.data.expectedTokens * group.priceUsd
      : null,
  });

  broadcastToGroup(groupId, { type: "buy", userId });
  res.json({
    mode: liveCapable ? "live" : "demo",
    txSignature: parsed.data.txSignature,
    membership: serializeMember(member, user, 0),
    onChainBalance: reconciled.onChainBalance,
  });
});

/* ───────── SELL ───────── */

router.post("/groups/:id/sell/build", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const groupId = parseId(req.params.id);
  if (groupId === null) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = SellBuildBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const ctx = await loadGroupAndUser(groupId, userId);
  if (!ctx) {
    res.status(404).json({ error: "Group or user not found" });
    return;
  }
  const { group, user } = ctx;

  // Admins cannot sell out (would orphan founder split)
  const [existing] = await db
    .select()
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, groupId),
        eq(groupMembersTable.userId, userId),
      ),
    );
  if (existing?.role === "admin") {
    res.status(400).json({
      error:
        "Founders can't sell their position from the chat — that would orphan the fee-share config.",
    });
    return;
  }

  const liveCapable =
    BAGS_CONFIG.liveMode && !!user.walletAddress && !!group.tokenMint;

  if (liveCapable) {
    try {
      const built = await liveBuildSellTx({
        userWallet: user.walletAddress!,
        tokenMint: group.tokenMint!,
        tokenAmount: parsed.data.tokenAmount,
        slippageBps: parsed.data.slippageBps,
      });
      res.json({
        mode: "live",
        txBase64: built.txBase64,
        expectedSol: built.expectedOutUi,
        expectedTokens: parsed.data.tokenAmount,
        priceImpactPct: built.priceImpactPct,
        slippageBps: built.slippageBps,
      });
    } catch (err) {
      req.log.error({ err }, "sell/build live failed");
      res
        .status(502)
        .json({ error: `Live sell failed: ${(err as Error).message}` });
    }
    return;
  }

  const expectedSol =
    group.priceUsd > 0 ? (parsed.data.tokenAmount * group.priceUsd) / 150 : 0;
  res.json({
    mode: "demo",
    txBase64: null,
    demoSignature: randomBase58(88),
    expectedSol,
    expectedTokens: parsed.data.tokenAmount,
    priceImpactPct: 0,
    slippageBps: parsed.data.slippageBps ?? 100,
  });
});

router.post("/groups/:id/sell/confirm", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const groupId = parseId(req.params.id);
  if (groupId === null) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = ConfirmBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const ctx = await loadGroupAndUser(groupId, userId);
  if (!ctx) {
    res.status(404).json({ error: "Group or user not found" });
    return;
  }
  const { group, user } = ctx;

  const liveCapable =
    BAGS_CONFIG.liveMode && !!user.walletAddress && !!group.tokenMint;

  if (liveCapable) {
    const verified = await liveVerifyTxSigner(
      parsed.data.txSignature,
      user.walletAddress!,
    );
    if (!verified.ok) {
      res
        .status(400)
        .json({ error: verified.reason || "Sell tx could not be verified." });
      return;
    }
  }

  // Live: reconcile from on-chain balance. Demo: drop the membership row.
  let removed = false;
  if (liveCapable) {
    const reconciled = await reconcileGroupMembership(group, user);
    removed = !reconciled.isHolder;
  } else {
    const [existing] = await db
      .select()
      .from(groupMembersTable)
      .where(
        and(
          eq(groupMembersTable.groupId, groupId),
          eq(groupMembersTable.userId, userId),
        ),
      );
    if (existing && existing.role !== "admin") {
      await db
        .delete(groupMembersTable)
        .where(
          and(
            eq(groupMembersTable.groupId, groupId),
            eq(groupMembersTable.userId, userId),
          ),
        );
      removed = true;
    }
  }

  await recordFeedEvent({
    kind: "sell",
    groupId,
    actorId: userId,
    summary: `${user.xHandle} sold $${group.ticker}${liveCapable ? " on-chain" : " (demo)"}`,
    amountUsd: null,
  });
  broadcastToGroup(groupId, { type: "sell", userId });

  res.json({
    mode: liveCapable ? "live" : "demo",
    txSignature: parsed.data.txSignature,
    removed,
  });
});

/* ───────── TIP (build + confirm) ───────── */

router.post(
  "/groups/:id/messages/:messageId/tip/build",
  async (req, res): Promise<void> => {
    const userId = req.session.userId;
    if (!userId) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }
    const groupId = parseId(req.params.id);
    const messageId = parseId(req.params.messageId);
    if (groupId === null || messageId === null) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const parsed = TipBuildBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const ctx = await loadGroupAndUser(groupId, userId);
    if (!ctx) {
      res.status(404).json({ error: "Group or user not found" });
      return;
    }
    const [msg] = await db
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.id, messageId));
    if (!msg || msg.groupId !== groupId) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    if (msg.userId === userId) {
      res.status(400).json({ error: "You can't tip your own message" });
      return;
    }
    const [recipient] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, msg.userId));
    if (!recipient) {
      res.status(404).json({ error: "Recipient not found" });
      return;
    }

    // Tips MUST move real tokens on-chain. We never record fake tips.
    const blockReason = !BAGS_CONFIG.liveMode
      ? "Tipping is disabled — Bags live mode is OFF on this server."
      : !ctx.user.walletAddress
      ? "Link a Solana wallet first — tips are real on-chain transfers."
      : !ctx.group.tokenMint
      ? "This group has no real token mint yet — tipping is unavailable."
      : !recipient.walletAddress
      ? `${recipient.xHandle} hasn't linked a payout wallet, so we can't route a real tip.`
      : null;
    if (blockReason) {
      res.status(409).json({ error: blockReason });
      return;
    }

    try {
      const built = await liveBuildTipTx({
        fromWallet: ctx.user.walletAddress!,
        toWallet: recipient.walletAddress!,
        tokenMint: ctx.group.tokenMint!,
        amountTokens: parsed.data.amountTokens,
      });
      res.json({
        mode: "live",
        txBase64: built.txBase64,
        amountTokens: parsed.data.amountTokens,
        amountUsd: parsed.data.amountTokens * ctx.group.priceUsd,
        recipient: recipient.xHandle,
      });
    } catch (err) {
      req.log.error({ err }, "tip/build live failed");
      res
        .status(502)
        .json({ error: `Live tip failed: ${(err as Error).message}` });
    }
  },
);

router.post(
  "/groups/:id/messages/:messageId/tip/confirm",
  async (req, res): Promise<void> => {
    const userId = req.session.userId;
    if (!userId) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }
    const groupId = parseId(req.params.id);
    const messageId = parseId(req.params.messageId);
    if (groupId === null || messageId === null) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const parsed = TipConfirmBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const ctx = await loadGroupAndUser(groupId, userId);
    if (!ctx) {
      res.status(404).json({ error: "Group or user not found" });
      return;
    }
    const [msg] = await db
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.id, messageId));
    if (!msg || msg.groupId !== groupId) {
      res.status(404).json({ error: "Message not found" });
      return;
    }

    const [recipient] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, msg.userId));
    if (!recipient) {
      res.status(404).json({ error: "Recipient not found" });
      return;
    }

    // Tips MUST move real tokens on-chain. We never record fake tips.
    const blockReason = !BAGS_CONFIG.liveMode
      ? "Tipping is disabled — Bags live mode is OFF on this server."
      : !ctx.user.walletAddress
      ? "Link a Solana wallet first — tips are real on-chain transfers."
      : !ctx.group.tokenMint
      ? "This group has no real token mint yet — tipping is unavailable."
      : !recipient.walletAddress
      ? `${recipient.xHandle} hasn't linked a payout wallet, so we can't route a real tip.`
      : null;
    if (blockReason) {
      res.status(409).json({ error: blockReason });
      return;
    }

    let verifiedTokens = parsed.data.amountTokens;

    const decimals = await getMintDecimals(ctx.group.tokenMint!);
    const minRaw = BigInt(
      Math.floor(parsed.data.amountTokens * Math.pow(10, decimals)),
    );
    const verified = await liveVerifySplTransfer({
      sig: parsed.data.txSignature,
      expectedSigner: ctx.user.walletAddress!,
      expectedMint: ctx.group.tokenMint!,
      expectedRecipient: recipient.walletAddress!,
      minRawAmount: minRaw,
    });
    if (!verified.ok) {
      res
        .status(400)
        .json({ error: verified.reason || "Tip transfer could not be verified." });
      return;
    }
    // Use on-chain raw amount as the authoritative number (prevents inflation).
    if (verified.rawAmount !== undefined) {
      verifiedTokens = Number(verified.rawAmount) / Math.pow(10, decimals);
    }

    const amountUsd = verifiedTokens * ctx.group.priceUsd;
    // Replay protection: unique partial index on tx_signature ensures only one
    // tip row per signature. onConflictDoNothing + empty returning() = duplicate.
    const inserted = await db
      .insert(tipsTable)
      .values({
        groupId,
        messageId,
        fromUserId: userId,
        toUserId: msg.userId,
        amountTokens: verifiedTokens,
        amountUsd,
        txSignature: parsed.data.txSignature,
      })
      .onConflictDoNothing({ target: tipsTable.txSignature })
      .returning();
    const tip = inserted[0];
    if (!tip) {
      res.status(409).json({ error: "This tip has already been recorded." });
      return;
    }
    await db
      .update(messagesTable)
      .set({
        tipTotalUsd: sql`${messagesTable.tipTotalUsd} + ${amountUsd}`,
      })
      .where(eq(messagesTable.id, messageId));

    // Lifetime fees: credit the recipient's member row and the group total so
    // leaderboards and the group card reflect real on-chain tip volume.
    await db
      .update(groupMembersTable)
      .set({
        lifetimeFeesUsd: sql`${groupMembersTable.lifetimeFeesUsd} + ${amountUsd}`,
      })
      .where(
        and(
          eq(groupMembersTable.groupId, groupId),
          eq(groupMembersTable.userId, msg.userId),
        ),
      );
    await db
      .update(groupsTable)
      .set({
        lifetimeFeesUsd: sql`${groupsTable.lifetimeFeesUsd} + ${amountUsd}`,
      })
      .where(eq(groupsTable.id, groupId));

    await recordFeedEvent({
      kind: "tip",
      groupId,
      actorId: userId,
      summary: `${ctx.user.displayName} tipped ${verifiedTokens.toFixed(2)} $${ctx.group.ticker}`,
      amountUsd,
    });

    if (msg.userId !== userId) {
      await createNotification({
        userId: msg.userId,
        kind: "tip",
        groupId,
        messageId,
        actorId: userId,
        summary: `@${ctx.user.xHandle} tipped you $${amountUsd.toFixed(2)} in $${ctx.group.ticker}`,
      });
    }

    const serialized = serializeTip(tip, ctx.user);
    broadcastToGroup(groupId, {
      type: "tip",
      tip: serialized,
      messageId,
    });

    res.json({ mode: "live", tip: serialized });
  },
);

/* ───────── RECONCILE (manual on-chain refresh) ───────── */

router.post("/groups/:id/reconcile", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const groupId = parseId(req.params.id);
  if (groupId === null) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const ctx = await loadGroupAndUser(groupId, userId);
  if (!ctx) {
    res.status(404).json({ error: "Group or user not found" });
    return;
  }
  const result = await reconcileGroupMembership(ctx.group, ctx.user);
  res.json(result);
});

export default router;
