import { logger } from "./logger";
import {
  liveLaunchGroupCoin,
  liveRebalanceFeeShare,
  type LiveSplit,
} from "./bags-live";

const PROTOCOL_PARTNER_KEY =
  process.env["BAGS_PARTNER_KEY"] ?? "GROUPCHAT_PARTNER_DEMO_KEY";
const PROTOCOL_BPS = Number(process.env["BAGS_PROTOCOL_BPS"] ?? "500");
// Live mode auto-engages when a BAGS_API_KEY is present. Set
// BAGS_LIVE_MODE=false to force-disable (e.g. running locally with the
// key but wanting demo behavior).
const LIVE_MODE =
  process.env["BAGS_LIVE_MODE"] === "false"
    ? false
    : process.env["BAGS_LIVE_MODE"] === "true" || !!process.env["BAGS_API_KEY"];

export const BAGS_CONFIG = {
  partnerKey: PROTOCOL_PARTNER_KEY,
  protocolBps: PROTOCOL_BPS,
  liveMode: LIVE_MODE,
};

function randomBase58(len: number): string {
  const alphabet =
    "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export interface BagsLaunchInput {
  name: string;
  ticker: string;
  description: string;
  imageUrl: string | null;
  splits: { recipient: string; basisPoints: number }[];
}

export interface BagsLaunchResult {
  tokenMint: string;
  feeShareConfig: string;
  bagsRequestId: string;
  txSignature: string;
}

export async function launchGroupCoin(
  input: BagsLaunchInput,
): Promise<BagsLaunchResult> {
  const totalBps = input.splits.reduce((s, x) => s + x.basisPoints, 0);
  if (totalBps > 10000) {
    throw new Error(`Splits exceed 10000 BPS (got ${totalBps})`);
  }

  if (LIVE_MODE) {
    const splits: LiveSplit[] = input.splits.map((s) => ({
      xHandle: s.recipient,
      basisPoints: s.basisPoints,
    }));
    const out = await liveLaunchGroupCoin({
      name: input.name,
      ticker: input.ticker,
      description: input.description,
      imageUrl: input.imageUrl,
      splits,
    });
    logger.info(
      { ticker: input.ticker, tokenMint: out.tokenMint },
      "Bags launchGroupCoin (live)",
    );
    return out;
  }

  const result: BagsLaunchResult = {
    tokenMint: randomBase58(44),
    feeShareConfig: randomBase58(44),
    bagsRequestId: `bags_${randomBase58(16)}`,
    txSignature: randomBase58(88),
  };

  logger.info(
    {
      ticker: input.ticker,
      tokenMint: result.tokenMint,
      protocolBps: PROTOCOL_BPS,
    },
    "Bags launchGroupCoin (demo mode)",
  );

  return result;
}

export interface BagsRebalanceInput {
  feeShareConfig: string;
  tokenMint: string;
  splits: { recipient: string; basisPoints: number }[];
}

export interface BagsRebalanceResult {
  txSignature: string;
  bagsRequestId: string;
}

export async function rebalanceFeeShare(
  input: BagsRebalanceInput,
): Promise<BagsRebalanceResult> {
  if (LIVE_MODE) {
    const splits: LiveSplit[] = input.splits.map((s) => ({
      xHandle: s.recipient,
      basisPoints: s.basisPoints,
    }));
    const out = await liveRebalanceFeeShare({
      tokenMint: input.tokenMint,
      splits,
    });
    logger.info(
      { tokenMint: input.tokenMint, txSignature: out.txSignature },
      "Bags rebalanceFeeShare (live)",
    );
    return out;
  }
  const result: BagsRebalanceResult = {
    txSignature: randomBase58(88),
    bagsRequestId: `bags_${randomBase58(16)}`,
  };
  logger.info(
    { feeShareConfig: input.feeShareConfig, txSignature: result.txSignature },
    "Bags rebalanceFeeShare (demo mode)",
  );
  return result;
}

export interface BagsTipInput {
  tokenMint: string;
  fromUserId: number;
  toUserId: number;
  amountTokens: number;
}

export interface BagsTipResult {
  txSignature: string;
  amountUsd: number;
}

export async function sendTip(
  input: BagsTipInput,
  priceUsd: number,
): Promise<BagsTipResult> {
  if (LIVE_MODE) {
    throw new Error(
      "Bags live mode is enabled but tip transfers are not yet wired (use SPL token transfer).",
    );
  }
  return {
    txSignature: randomBase58(88),
    amountUsd: input.amountTokens * priceUsd,
  };
}
