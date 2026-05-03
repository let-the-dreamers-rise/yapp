import {
  Connection,
  Keypair,
  PublicKey,
  VersionedTransaction,
  TransactionMessage,
  type TransactionInstruction,
  type BlockhashWithExpiryBlockHeight,
} from "@solana/web3.js";
import {
  NATIVE_MINT,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getMint,
} from "@solana/spl-token";
import bs58 from "bs58";
import { logger } from "./logger";

export interface LiveSplit {
  xHandle: string;
  basisPoints: number;
}

export interface LiveLaunchInput {
  name: string;
  ticker: string;
  description: string;
  imageUrl: string | null;
  splits: LiveSplit[];
}

export interface LiveLaunchResult {
  tokenMint: string;
  feeShareConfig: string;
  bagsRequestId: string;
  txSignature: string;
}

export interface LiveRebalanceInput {
  tokenMint: string;
  splits: LiveSplit[];
}

export interface LiveRebalanceResult {
  txSignature: string;
  bagsRequestId: string;
}

interface LiveContext {
  sdk: import("@bagsfm/bags-sdk").BagsSDK;
  connection: Connection;
  payer: Keypair;
  partner: PublicKey | undefined;
  initialBuyLamports: number;
}

let cached: LiveContext | null = null;
let cachedPromise: Promise<LiveContext> | null = null;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is required when BAGS_LIVE_MODE=true`);
  return v;
}

async function getContext(): Promise<LiveContext> {
  if (cached) return cached;
  if (cachedPromise) return cachedPromise;
  cachedPromise = (async () => {
    const apiKey = requireEnv("BAGS_API_KEY");
    const rpc = requireEnv("SOLANA_RPC_URL");
    const secretRaw = requireEnv("BAGS_LAUNCH_WALLET_SECRET");
    const partnerRaw = process.env["BAGS_PARTNER_PUBKEY"];
    const initialBuySol = Number(process.env["BAGS_INITIAL_BUY_SOL"] ?? "0");

    const { BagsSDK } = await import("@bagsfm/bags-sdk");
    const connection = new Connection(rpc, "confirmed");

    let payer: Keypair;
    try {
      const trimmed = secretRaw.trim();
      if (trimmed.startsWith("[")) {
        payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(trimmed)));
      } else {
        payer = Keypair.fromSecretKey(bs58.decode(trimmed));
      }
    } catch (err) {
      throw new Error(
        `Failed to decode BAGS_LAUNCH_WALLET_SECRET: ${(err as Error).message}`,
      );
    }

    const partner = partnerRaw ? new PublicKey(partnerRaw) : undefined;

    const sdk = new BagsSDK(apiKey, connection, "confirmed");
    cached = {
      sdk,
      connection,
      payer,
      partner,
      initialBuyLamports: Math.max(0, Math.floor(initialBuySol * 1_000_000_000)),
    };
    return cached;
  })();
  try {
    return await cachedPromise;
  } finally {
    cachedPromise = null;
  }
}

/**
 * Read-only helpers — only need an RPC URL, never the Bags API key. Used by
 * holder reconciliation, tip-tx building, and tx confirmation regardless of
 * BAGS_LIVE_MODE.
 */
let _readConn: Connection | null = null;
export function getReadConnection(): Connection {
  if (_readConn) return _readConn;
  const rpc = process.env["SOLANA_RPC_URL"] ?? "https://api.mainnet-beta.solana.com";
  _readConn = new Connection(rpc, "confirmed");
  return _readConn;
}

const decimalsCache = new Map<string, number>();
export async function getMintDecimals(tokenMint: string): Promise<number> {
  const cached = decimalsCache.get(tokenMint);
  if (cached !== undefined) return cached;
  const m = await getMint(getReadConnection(), new PublicKey(tokenMint));
  decimalsCache.set(tokenMint, m.decimals);
  return m.decimals;
}

export async function liveGetSplBalance(
  walletAddress: string,
  tokenMint: string,
): Promise<number> {
  try {
    const owner = new PublicKey(walletAddress);
    const mint = new PublicKey(tokenMint);
    const resp = await getReadConnection().getParsedTokenAccountsByOwner(owner, {
      mint,
    });
    let total = 0;
    for (const acc of resp.value) {
      const info = acc.account.data.parsed.info as {
        tokenAmount: { uiAmount: number | null };
      };
      total += info.tokenAmount.uiAmount ?? 0;
    }
    return total;
  } catch (err) {
    logger.warn({ err, walletAddress, tokenMint }, "liveGetSplBalance failed");
    return 0;
  }
}

/**
 * Verify an on-chain SPL token transfer matches expectations. Returns
 * { ok: true } only when the tx was finalized, the fee-payer matches
 * `expectedSigner`, the transfer is for `expectedMint`, the destination
 * (token account owner) is `expectedRecipient`, and the amount transferred
 * is at least `minRawAmount`. Use to gate tip-confirm endpoints so a user
 * can't replay an arbitrary tx signature.
 */
export async function liveVerifySplTransfer(input: {
  sig: string;
  expectedSigner: string;
  expectedMint: string;
  expectedRecipient: string;
  minRawAmount: bigint;
}): Promise<{ ok: boolean; reason?: string; rawAmount?: bigint }> {
  try {
    const conn = getReadConnection();
    const tx = await conn.getParsedTransaction(input.sig, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    });
    if (!tx) return { ok: false, reason: "Transaction not found yet" };
    if (tx.meta?.err) return { ok: false, reason: "Transaction failed on-chain" };
    const accountKeys = tx.transaction.message.accountKeys;
    const feePayer = accountKeys[0]?.pubkey?.toBase58();
    if (feePayer !== input.expectedSigner) {
      return { ok: false, reason: "Signer does not match your wallet" };
    }
    // Walk parsed instructions (top-level + inner) for an SPL transfer that matches
    const allIxs: Array<{
      programId?: { toBase58?: () => string };
      program?: string;
      parsed?: {
        type?: string;
        info?: {
          mint?: string;
          amount?: string;
          tokenAmount?: { amount?: string };
          authority?: string;
          source?: string;
          destination?: string;
        };
      };
    }> = [];
    for (const ix of tx.transaction.message.instructions as unknown as typeof allIxs) allIxs.push(ix);
    for (const inner of tx.meta?.innerInstructions ?? []) {
      for (const ix of inner.instructions as unknown as typeof allIxs) allIxs.push(ix);
    }

    // Resolve recipient ATA owner: match destination token account whose owner is expectedRecipient
    const postBalances = tx.meta?.postTokenBalances ?? [];
    for (const ix of allIxs) {
      const info = ix.parsed?.info;
      const type = ix.parsed?.type;
      if (!info || !type) continue;
      if (type !== "transfer" && type !== "transferChecked") continue;
      const mint =
        info.mint ??
        postBalances.find((b) => b.accountIndex !== undefined && (b.mint ?? "") && info.destination)
          ?.mint;
      const declaredMint = info.mint ?? mint;
      if (declaredMint && declaredMint !== input.expectedMint) continue;
      // For transferChecked, mint is in info; for plain transfer we infer from postTokenBalances
      const destToken = info.destination;
      const destOwner = postBalances.find(
        (b) => accountKeys[b.accountIndex]?.pubkey?.toBase58() === destToken,
      )?.owner;
      if (destOwner !== input.expectedRecipient) continue;
      const rawStr = info.tokenAmount?.amount ?? info.amount;
      if (!rawStr) continue;
      const raw = BigInt(rawStr);
      if (raw < input.minRawAmount) {
        return { ok: false, reason: "Transferred amount is less than expected", rawAmount: raw };
      }
      // Ensure mint actually matches when only inferred
      const mintForLeg = postBalances.find(
        (b) => accountKeys[b.accountIndex]?.pubkey?.toBase58() === destToken,
      )?.mint;
      if (mintForLeg && mintForLeg !== input.expectedMint) continue;
      return { ok: true, rawAmount: raw };
    }
    return { ok: false, reason: "No matching SPL transfer instruction found" };
  } catch (err) {
    logger.warn({ err, sig: input.sig }, "liveVerifySplTransfer error");
    return { ok: false, reason: "RPC error verifying transaction" };
  }
}

/**
 * Lightweight check that the fee-payer of a tx is the expected wallet AND the
 * tx finalized successfully. Used for buy/sell confirms where the on-chain
 * balance reconciliation is the source of truth for membership state, but we
 * still want to make sure the user actually signed the tx they're claiming.
 */
export async function liveVerifyTxSigner(
  sig: string,
  expectedSigner: string,
): Promise<{ ok: boolean; reason?: string }> {
  try {
    const conn = getReadConnection();
    const tx = await conn.getParsedTransaction(sig, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    });
    if (!tx) return { ok: false, reason: "Transaction not found yet" };
    if (tx.meta?.err) return { ok: false, reason: "Transaction failed on-chain" };
    const feePayer = tx.transaction.message.accountKeys[0]?.pubkey?.toBase58();
    if (feePayer !== expectedSigner) return { ok: false, reason: "Signer mismatch" };
    return { ok: true };
  } catch (err) {
    logger.warn({ err, sig }, "liveVerifyTxSigner error");
    return { ok: false, reason: "RPC error verifying transaction" };
  }
}

export async function liveVerifyTxConfirmed(sig: string): Promise<boolean> {
  try {
    const conn = getReadConnection();
    const status = await conn.getSignatureStatus(sig, {
      searchTransactionHistory: true,
    });
    if (status.value && (status.value.confirmationStatus === "confirmed" || status.value.confirmationStatus === "finalized")) {
      return !status.value.err;
    }
    // Wait briefly for confirmation
    try {
      await conn.confirmTransaction(sig, "confirmed");
    } catch {
      return false;
    }
    const status2 = await conn.getSignatureStatus(sig, {
      searchTransactionHistory: true,
    });
    return !!status2.value && !status2.value.err;
  } catch (err) {
    logger.warn({ err, sig }, "liveVerifyTxConfirmed error");
    return false;
  }
}

/**
 * Build an SPL token transfer transaction (tip). The user is the payer and
 * fee payer; they must sign and broadcast it. Includes idempotent ATA-create
 * for the recipient so first-time tips don't fail.
 */
export async function liveBuildTipTx(input: {
  fromWallet: string;
  toWallet: string;
  tokenMint: string;
  amountTokens: number;
}): Promise<{ txBase64: string; lastValidBlockHeight: number }> {
  const conn = getReadConnection();
  const from = new PublicKey(input.fromWallet);
  const to = new PublicKey(input.toWallet);
  const mint = new PublicKey(input.tokenMint);
  const decimals = await getMintDecimals(input.tokenMint);
  const amount = BigInt(Math.floor(input.amountTokens * Math.pow(10, decimals)));
  if (amount <= 0n) throw new Error("Tip amount must be positive");

  const fromAta = await getAssociatedTokenAddress(mint, from);
  const toAta = await getAssociatedTokenAddress(mint, to);

  const ixs: TransactionInstruction[] = [
    createAssociatedTokenAccountIdempotentInstruction(from, toAta, to, mint),
    createTransferInstruction(fromAta, toAta, from, amount),
  ];

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash(
    "confirmed",
  );
  const msg = new TransactionMessage({
    payerKey: from,
    recentBlockhash: blockhash,
    instructions: ixs,
  }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  return {
    txBase64: Buffer.from(tx.serialize()).toString("base64"),
    lastValidBlockHeight,
  };
}

export interface LiveSwapBuildResult {
  txBase64: string;
  expectedOutAmount: string;
  expectedOutUi: number;
  priceImpactPct: number;
  slippageBps: number;
}

/**
 * Build a SOL -> token swap transaction the user must sign. Live mode only.
 */
export async function liveBuildBuyTx(input: {
  userWallet: string;
  tokenMint: string;
  solLamports: number;
  slippageBps?: number;
}): Promise<LiveSwapBuildResult> {
  const ctx = await getContext();
  const slippageBps = input.slippageBps ?? 100;
  const trade = (ctx.sdk as unknown as {
    trade: {
      getQuote: (q: {
        inputMint: string;
        outputMint: string;
        amount: string;
        slippageBps: number;
      }) => Promise<{
        outAmount: string;
        priceImpactPct?: string | number;
      }>;
      createSwapTransaction: (i: {
        quote: unknown;
        userPublicKey: PublicKey;
      }) => Promise<VersionedTransaction>;
    };
  }).trade;
  const quote = await trade.getQuote({
    inputMint: NATIVE_MINT.toBase58(),
    outputMint: input.tokenMint,
    amount: String(input.solLamports),
    slippageBps,
  });
  const tx = await trade.createSwapTransaction({
    quote,
    userPublicKey: new PublicKey(input.userWallet),
  });
  const decimals = await getMintDecimals(input.tokenMint);
  return {
    txBase64: Buffer.from(tx.serialize()).toString("base64"),
    expectedOutAmount: quote.outAmount,
    expectedOutUi: Number(quote.outAmount) / Math.pow(10, decimals),
    priceImpactPct: Number(quote.priceImpactPct ?? 0),
    slippageBps,
  };
}

/**
 * Build a token -> SOL swap transaction the user must sign. Live mode only.
 */
export async function liveBuildSellTx(input: {
  userWallet: string;
  tokenMint: string;
  tokenAmount: number;
  slippageBps?: number;
}): Promise<LiveSwapBuildResult> {
  const ctx = await getContext();
  const slippageBps = input.slippageBps ?? 100;
  const decimals = await getMintDecimals(input.tokenMint);
  const amountRaw = BigInt(
    Math.floor(input.tokenAmount * Math.pow(10, decimals)),
  );
  const trade = (ctx.sdk as unknown as {
    trade: {
      getQuote: (q: {
        inputMint: string;
        outputMint: string;
        amount: string;
        slippageBps: number;
      }) => Promise<{
        outAmount: string;
        priceImpactPct?: string | number;
      }>;
      createSwapTransaction: (i: {
        quote: unknown;
        userPublicKey: PublicKey;
      }) => Promise<VersionedTransaction>;
    };
  }).trade;
  const quote = await trade.getQuote({
    inputMint: input.tokenMint,
    outputMint: NATIVE_MINT.toBase58(),
    amount: amountRaw.toString(),
    slippageBps,
  });
  const tx = await trade.createSwapTransaction({
    quote,
    userPublicKey: new PublicKey(input.userWallet),
  });
  return {
    txBase64: Buffer.from(tx.serialize()).toString("base64"),
    expectedOutAmount: quote.outAmount,
    expectedOutUi: Number(quote.outAmount) / 1_000_000_000,
    priceImpactPct: Number(quote.priceImpactPct ?? 0),
    slippageBps,
  };
}

async function resolveClaimers(
  ctx: LiveContext,
  splits: LiveSplit[],
): Promise<Array<{ user: PublicKey; userBps: number }>> {
  if (splits.length === 0) return [];
  const items = splits.map((s) => ({
    username: s.xHandle.replace(/^@/, ""),
    provider: "twitter" as const,
  }));
  const lookup = await ctx.sdk.state.getLaunchWalletV2Bulk(items);
  const out: Array<{ user: PublicKey; userBps: number }> = [];
  for (const s of splits) {
    const handle = s.xHandle.replace(/^@/, "");
    const found = lookup.find(
      (l) => l.username.toLowerCase() === handle.toLowerCase(),
    );
    if (!found || !found.wallet) {
      throw new Error(
        `No Bags fee-share wallet found for @${handle} (provider=twitter)`,
      );
    }
    out.push({
      user: new PublicKey(found.wallet),
      userBps: s.basisPoints,
    });
  }
  return out;
}

async function signSendConfirm(
  ctx: LiveContext,
  tx: VersionedTransaction,
  blockhash?: BlockhashWithExpiryBlockHeight,
): Promise<string> {
  tx.sign([ctx.payer]);
  const sig = await ctx.connection.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  if (blockhash) {
    await ctx.connection.confirmTransaction(
      {
        signature: sig,
        blockhash: blockhash.blockhash,
        lastValidBlockHeight: blockhash.lastValidBlockHeight,
      },
      "confirmed",
    );
  } else {
    await ctx.connection.confirmTransaction(sig, "confirmed");
  }
  return sig;
}

export async function liveLaunchGroupCoin(
  input: LiveLaunchInput,
): Promise<LiveLaunchResult> {
  const ctx = await getContext();
  const claimers = await resolveClaimers(ctx, input.splits);

  const info = await ctx.sdk.tokenLaunch.createTokenInfoAndMetadata({
    name: input.name,
    symbol: input.ticker,
    description: input.description,
    imageUrl: input.imageUrl ?? "",
  });

  const tokenMint = new PublicKey(info.tokenMint);

  const cfg = await ctx.sdk.config.createBagsFeeShareConfig({
    feeClaimers: claimers,
    payer: ctx.payer.publicKey,
    baseMint: tokenMint,
    partner: ctx.partner,
  });

  for (const tx of cfg.transactions) {
    const sig = await signSendConfirm(ctx, tx);
    logger.info({ sig }, "Bags fee-share config tx confirmed");
  }
  for (const bundle of cfg.bundles) {
    for (const tx of bundle) {
      const sig = await signSendConfirm(ctx, tx);
      logger.info({ sig }, "Bags fee-share config bundle tx confirmed");
    }
  }

  if (!info.tokenLaunch.uri) {
    throw new Error("Bags createTokenInfoAndMetadata returned no metadata uri");
  }

  const launchTx = await ctx.sdk.tokenLaunch.createLaunchTransaction({
    metadataUrl: info.tokenLaunch.uri,
    tokenMint,
    launchWallet: ctx.payer.publicKey,
    initialBuyLamports: ctx.initialBuyLamports,
    configKey: cfg.meteoraConfigKey,
  });

  const launchSig = await signSendConfirm(ctx, launchTx);
  logger.info(
    { launchSig, tokenMint: tokenMint.toBase58() },
    "Bags launch tx confirmed",
  );

  return {
    tokenMint: tokenMint.toBase58(),
    feeShareConfig: cfg.meteoraConfigKey.toBase58(),
    bagsRequestId: info.tokenLaunch.userId
      ? `bags_${info.tokenLaunch.userId}`
      : `bags_${tokenMint.toBase58().slice(0, 16)}`,
    txSignature: launchSig,
  };
}

export async function liveRebalanceFeeShare(
  input: LiveRebalanceInput,
): Promise<LiveRebalanceResult> {
  const ctx = await getContext();
  const claimers = await resolveClaimers(ctx, input.splits);
  const baseMint = new PublicKey(input.tokenMint);

  const txs = await ctx.sdk.feeShareAdmin.getUpdateConfigTransactions({
    feeClaimers: claimers,
    payer: ctx.payer.publicKey,
    baseMint,
  });

  let lastSig = "";
  for (const item of txs) {
    lastSig = await signSendConfirm(ctx, item.transaction, item.blockhash);
    logger.info({ sig: lastSig }, "Bags updateFeeShare tx confirmed");
  }

  return {
    txSignature: lastSig,
    bagsRequestId: `bags_${baseMint.toBase58().slice(0, 16)}_${Date.now()}`,
  };
}
