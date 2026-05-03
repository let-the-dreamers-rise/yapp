import {
  Connection,
  Keypair,
  PublicKey,
  VersionedTransaction,
  type BlockhashWithExpiryBlockHeight,
} from "@solana/web3.js";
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
