import { Router, type IRouter } from "express";
import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { LinkWalletBody, PatchMeBody } from "@workspace/api-zod";
import { serializeUser } from "../lib/serialize";
import {
  buildAuthorizeUrl,
  createPkcePair,
  exchangeCodeForToken,
  fetchXUser,
  getXOAuthConfig,
} from "../lib/x-oauth";
import {
  WALLET_NONCE_TTL_MS,
  buildWalletChallengeMessage,
  verifyWalletSignature,
} from "../lib/wallet";

const router: IRouter = Router();

router.get("/me", async (req, res): Promise<void> => {
  const liveMode =
    process.env["BAGS_LIVE_MODE"] === "false"
      ? false
      : process.env["BAGS_LIVE_MODE"] === "true" || !!process.env["BAGS_API_KEY"];
  const userId = req.session.userId;
  if (!userId) {
    res.json({ user: null, bagsLiveMode: liveMode });
    return;
  }
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  if (!user) {
    res.json({ user: null, bagsLiveMode: liveMode });
    return;
  }
  res.json({ user: serializeUser(user), bagsLiveMode: liveMode });
});

router.get("/auth/x/start", (req, res): void => {
  let config;
  try {
    config = getXOAuthConfig(req);
  } catch (err) {
    req.log.error({ err }, "X OAuth misconfigured");
    res.status(500).json({
      error:
        "X OAuth is not configured on this server. Set X_CLIENT_ID (and X_CLIENT_SECRET if confidential).",
    });
    return;
  }

  const state = crypto.randomBytes(16).toString("hex");
  const { verifier, challenge } = createPkcePair();
  const rawReturn =
    typeof req.query["returnTo"] === "string" ? req.query["returnTo"] : "/";
  // Only allow same-origin relative paths to prevent open-redirect abuse.
  const returnTo =
    rawReturn.startsWith("/") && !rawReturn.startsWith("//") ? rawReturn : "/";

  req.session.xOAuth = { state, codeVerifier: verifier, returnTo };
  req.session.save((err) => {
    if (err) {
      req.log.error({ err }, "Failed saving session before X redirect");
      res.status(500).json({ error: "Session error" });
      return;
    }
    res.redirect(buildAuthorizeUrl(config, state, challenge));
  });
});

router.get("/auth/x/callback", async (req, res): Promise<void> => {
  const code = typeof req.query["code"] === "string" ? req.query["code"] : null;
  const state =
    typeof req.query["state"] === "string" ? req.query["state"] : null;
  const errorParam =
    typeof req.query["error"] === "string" ? req.query["error"] : null;

  const pending = req.session.xOAuth;
  const returnTo = pending?.returnTo ?? "/";
  delete req.session.xOAuth;

  if (errorParam) {
    res.redirect(`${returnTo}?xAuth=denied`);
    return;
  }
  if (!code || !state || !pending || pending.state !== state) {
    res.redirect(`${returnTo}?xAuth=invalid_state`);
    return;
  }

  let config;
  try {
    config = getXOAuthConfig(req);
  } catch (err) {
    req.log.error({ err }, "X OAuth misconfigured at callback");
    res.redirect(`${returnTo}?xAuth=server_misconfigured`);
    return;
  }

  try {
    const token = await exchangeCodeForToken(
      config,
      code,
      pending.codeVerifier,
    );
    const xUser = await fetchXUser(token.access_token);

    const xUserId = xUser.id;
    const handle = xUser.username.toLowerCase();
    const displayName = xUser.name || xUser.username;
    const avatarUrl =
      xUser.profile_image_url?.replace("_normal", "") ?? null;

    let [existing] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.xUserId, xUserId));

    if (!existing) {
      // Fall back to handle match for legacy demo users without xUserId
      [existing] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.xHandle, handle));
    }

    let user;
    if (existing) {
      [user] = await db
        .update(usersTable)
        .set({
          xUserId,
          xHandle: handle,
          displayName,
          avatarUrl: avatarUrl ?? existing.avatarUrl,
        })
        .where(eq(usersTable.id, existing.id))
        .returning();
    } else {
      [user] = await db
        .insert(usersTable)
        .values({
          xUserId,
          xHandle: handle,
          displayName,
          avatarUrl,
        })
        .returning();
    }

    if (!user) {
      throw new Error("Failed to upsert user");
    }
    req.session.userId = user.id;
    req.session.save((err) => {
      if (err) {
        req.log.error({ err }, "Failed saving session after X login");
        res.redirect(`${returnTo}?xAuth=session_error`);
        return;
      }
      res.redirect(`${returnTo}?xAuth=ok`);
    });
  } catch (err) {
    req.log.error({ err }, "X OAuth callback failed");
    res.redirect(`${returnTo}?xAuth=token_error`);
  }
});

router.patch("/me", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const parsed = PatchMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const patch: Partial<typeof usersTable.$inferInsert> = {};
  if (parsed.data.avatarUrl !== undefined) patch.avatarUrl = parsed.data.avatarUrl;
  if (parsed.data.displayName !== undefined) patch.displayName = parsed.data.displayName;
  if (Object.keys(patch).length === 0) {
    const [u] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!u) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(serializeUser(u));
    return;
  }
  const [updated] = await db
    .update(usersTable)
    .set(patch)
    .where(eq(usersTable.id, userId))
    .returning();
  if (!updated) {
    res.status(500).json({ error: "Failed to update" });
    return;
  }
  res.json(serializeUser(updated));
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  req.session.destroy(() => {
    res.status(204).end();
  });
});

router.post("/auth/wallet/challenge", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  if (!user) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }

  const nonce = crypto.randomBytes(24).toString("hex");
  const issuedAt = Date.now();
  req.session.walletNonce = { nonce, issuedAt };

  const message = buildWalletChallengeMessage(nonce, user.xHandle);
  res.json({
    nonce,
    message,
    expiresAt: new Date(issuedAt + WALLET_NONCE_TTL_MS).toISOString(),
  });
});

router.post("/auth/wallet/link", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const parsed = LinkWalletBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const stored = req.session.walletNonce;
  if (!stored || stored.nonce !== parsed.data.nonce) {
    res.status(400).json({ error: "Unknown or expired nonce" });
    return;
  }
  if (Date.now() - stored.issuedAt > WALLET_NONCE_TTL_MS) {
    delete req.session.walletNonce;
    res.status(400).json({ error: "Nonce expired" });
    return;
  }

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  if (!user) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }

  const message = buildWalletChallengeMessage(stored.nonce, user.xHandle);
  const ok = verifyWalletSignature({
    message,
    signatureBase58: parsed.data.signature,
    publicKeyBase58: parsed.data.publicKey,
  });
  if (!ok) {
    res.status(400).json({ error: "Signature verification failed" });
    return;
  }

  delete req.session.walletNonce;

  const [updated] = await db
    .update(usersTable)
    .set({
      walletAddress: parsed.data.publicKey,
      walletLinkedAt: new Date(),
    })
    .where(eq(usersTable.id, userId))
    .returning();
  if (!updated) {
    res.status(500).json({ error: "Failed to link wallet" });
    return;
  }
  res.json(serializeUser(updated));
});

router.delete("/auth/wallet", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const [updated] = await db
    .update(usersTable)
    .set({ walletAddress: null, walletLinkedAt: null })
    .where(eq(usersTable.id, userId))
    .returning();
  if (!updated) {
    res.status(500).json({ error: "Failed to unlink wallet" });
    return;
  }
  res.json(serializeUser(updated));
});

export default router;
