/**
 * Seeds 3 plausible demo groups with realistic chat history so judges /
 * visitors land on something alive instead of empty rooms.
 *
 * - Idempotent: re-running won't duplicate users / groups / messages.
 * - Pure DB writes — no on-chain calls. tokenMint stays null so the live
 *   reconcile loop skips these rows (demo-only).
 *
 * Usage: pnpm --filter @workspace/scripts run seed-demo
 */
import {
  db,
  usersTable,
  groupsTable,
  groupMembersTable,
  messagesTable,
  pool,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";

interface DemoUser {
  xHandle: string;
  displayName: string;
}

interface DemoGroup {
  name: string;
  ticker: string;
  description: string;
  priceUsd: number;
  marketCapUsd: number;
  volume24hUsd: number;
  lifetimeFeesUsd: number;
  members: { handle: string; bps: number; lifetimeFeesUsd: number; role?: "admin" | "member" }[];
  messages: { handle: string; content: string; minutesAgo: number }[];
}

const DEMO_USERS: DemoUser[] = [
  { xHandle: "alex_eth", displayName: "Alex" },
  { xHandle: "naomi_sol", displayName: "Naomi" },
  { xHandle: "kenji_dev", displayName: "Kenji" },
  { xHandle: "mira_quant", displayName: "Mira" },
  { xHandle: "deep_value", displayName: "Deep" },
  { xHandle: "lulu_web3", displayName: "Lulu" },
  { xHandle: "rafa_chain", displayName: "Rafa" },
  { xHandle: "satoshi_jr", displayName: "SatoshiJr" },
  { xHandle: "vega_trades", displayName: "Vega" },
  { xHandle: "ami_pixels", displayName: "Ami" },
  { xHandle: "owen_long", displayName: "Owen" },
  { xHandle: "iris_node", displayName: "Iris" },
];

const DEMO_GROUPS: DemoGroup[] = [
  {
    name: "Solana Alpha Den",
    ticker: "DEN",
    description:
      "Long-Solana traders sharing same-day setups. Hold 1 DEN to read; talk to keep it.",
    priceUsd: 0.0421,
    marketCapUsd: 421_000,
    volume24hUsd: 38_400,
    lifetimeFeesUsd: 1_924,
    members: [
      { handle: "alex_eth", bps: 2400, lifetimeFeesUsd: 462, role: "admin" },
      { handle: "naomi_sol", bps: 1850, lifetimeFeesUsd: 356 },
      { handle: "vega_trades", bps: 1620, lifetimeFeesUsd: 311 },
      { handle: "deep_value", bps: 1300, lifetimeFeesUsd: 250 },
      { handle: "rafa_chain", bps: 1100, lifetimeFeesUsd: 211 },
      { handle: "owen_long", bps: 730, lifetimeFeesUsd: 140 },
      { handle: "iris_node", bps: 500, lifetimeFeesUsd: 96, role: "member" },
    ],
    messages: [
      { handle: "alex_eth", content: "morning. WIF holding the 4h trendline cleanly so far.", minutesAgo: 360 },
      { handle: "naomi_sol", content: "size on JUP looks weak below 0.91 imo, watching for a flush", minutesAgo: 354 },
      { handle: "vega_trades", content: "agreed, set my bid at 0.88. if it taps I add", minutesAgo: 348 },
      { handle: "deep_value", content: "im still up on the BONK runner from tuesday, taking a third off here", minutesAgo: 330 },
      { handle: "rafa_chain", content: "nice. DEN is paying out btw — refreshed leaderboard, alex pulled ahead this week", minutesAgo: 312 },
      { handle: "alex_eth", content: "lol it pays to actually post. the lurkers got their bps cut on sunday", minutesAgo: 308 },
      { handle: "naomi_sol", content: "system works. printed me $58 last week for what im already doing here", minutesAgo: 300 },
      { handle: "owen_long", content: "first time in a chat where shutting up actually costs me something", minutesAgo: 240 },
      { handle: "iris_node", content: "joining the convo — saw the rebalance. im at 500 bps and trying to climb", minutesAgo: 180 },
      { handle: "vega_trades", content: "PYTH update is bullish, watching for breakout on the 1h", minutesAgo: 120 },
      { handle: "alex_eth", content: "tipping iris 5 USDC for the macro take last night. that aged well.", minutesAgo: 95 },
      { handle: "deep_value", content: "ser the $DEN partner fee just hit my wallet. love a system that pays you back", minutesAgo: 60 },
      { handle: "naomi_sol", content: "ok JUP just tagged 0.88. who else is filled?", minutesAgo: 22 },
      { handle: "vega_trades", content: "filled. tight stop at 0.865.", minutesAgo: 18 },
      { handle: "rafa_chain", content: "im in. nice one naomi.", minutesAgo: 14 },
    ],
  },
  {
    name: "Pixel Lab DAO",
    ticker: "PXL",
    description:
      "Generative artists shipping pixel collections. Royalty splits favor the people actually drawing.",
    priceUsd: 0.0118,
    marketCapUsd: 118_000,
    volume24hUsd: 9_200,
    lifetimeFeesUsd: 612,
    members: [
      { handle: "ami_pixels", bps: 3200, lifetimeFeesUsd: 196, role: "admin" },
      { handle: "lulu_web3", bps: 2100, lifetimeFeesUsd: 128 },
      { handle: "kenji_dev", bps: 1700, lifetimeFeesUsd: 104 },
      { handle: "mira_quant", bps: 1400, lifetimeFeesUsd: 86 },
      { handle: "satoshi_jr", bps: 1100, lifetimeFeesUsd: 67 },
      { handle: "owen_long", bps: 500, lifetimeFeesUsd: 31 },
    ],
    messages: [
      { handle: "ami_pixels", content: "drop 04 mocks are up in the pinned. feedback before friday please", minutesAgo: 600 },
      { handle: "lulu_web3", content: "love the palette on #7 and #12. the rest read a bit muddy on dark mode", minutesAgo: 580 },
      { handle: "kenji_dev", content: "minting contract is ready — 500 supply, royalties wired to the PXL fee share", minutesAgo: 500 },
      { handle: "mira_quant", content: "if we keep it at 500 supply the per-holder eq math is cleaner. +1", minutesAgo: 490 },
      { handle: "satoshi_jr", content: "can we put the rebalance formula in the README so collectors get it?", minutesAgo: 380 },
      { handle: "ami_pixels", content: "yes. ill add a snippet showing why posting > buying-and-shutting-up", minutesAgo: 360 },
      { handle: "lulu_web3", content: "tip dropped for kenji — the contract is clean as hell", minutesAgo: 300 },
      { handle: "kenji_dev", content: "appreciated. dropping the audit-lite doc tonight", minutesAgo: 295 },
      { handle: "owen_long", content: "lurker checking in. holding 200 PXL, going to try to actually contribute", minutesAgo: 200 },
      { handle: "ami_pixels", content: "do it. cap table moves on activity, not on entry price", minutesAgo: 198 },
      { handle: "mira_quant", content: "render farm finished. uploading drop 04 finals now.", minutesAgo: 30 },
    ],
  },
  {
    name: "Founder Loop",
    ticker: "LOOP",
    description:
      "Pre-seed and seed founders trading scars. Hold LOOP to be in the room. Earn LOOP by helping.",
    priceUsd: 0.0735,
    marketCapUsd: 735_000,
    volume24hUsd: 51_800,
    lifetimeFeesUsd: 2_410,
    members: [
      { handle: "naomi_sol", bps: 2800, lifetimeFeesUsd: 674, role: "admin" },
      { handle: "mira_quant", bps: 1900, lifetimeFeesUsd: 458 },
      { handle: "alex_eth", bps: 1600, lifetimeFeesUsd: 386 },
      { handle: "kenji_dev", bps: 1300, lifetimeFeesUsd: 313 },
      { handle: "lulu_web3", bps: 900, lifetimeFeesUsd: 217 },
      { handle: "satoshi_jr", bps: 700, lifetimeFeesUsd: 169 },
      { handle: "deep_value", bps: 300, lifetimeFeesUsd: 72 },
    ],
    messages: [
      { handle: "naomi_sol", content: "weekly thread: what shipped, what broke, what pivoted. go.", minutesAgo: 720 },
      { handle: "mira_quant", content: "shipped a v0 of the underwriting model. broke prod twice. pivoting from b2c to b2b channel partner", minutesAgo: 700 },
      { handle: "alex_eth", content: "shipped the new pricing page. 14% lift in trial signups week 1. nothing broke (suspicious)", minutesAgo: 660 },
      { handle: "kenji_dev", content: "ship: hired #3. break: terraform state corruption ate a whole afternoon. pivot: none", minutesAgo: 640 },
      { handle: "naomi_sol", content: "alex — 14% on what baseline? if the funnel is still the same convert step itll wash out", minutesAgo: 620 },
      { handle: "alex_eth", content: "fair. cohorting now. ill report back next week with the converted-trial number", minutesAgo: 615 },
      { handle: "lulu_web3", content: "anyone here run a referral program for a B2B SaaS that actually worked?", minutesAgo: 540 },
      { handle: "mira_quant", content: "yes — paying $200 cash on closed-won, not on signup. cut our CAC by ~40%", minutesAgo: 530 },
      { handle: "lulu_web3", content: "saving this. tipping $10 USDC for the answer", minutesAgo: 528 },
      { handle: "satoshi_jr", content: "rebalance preview shows naomi at 2.8k bps next sunday — earned every basis point", minutesAgo: 300 },
      { handle: "naomi_sol", content: "the room earns the room. love that we built this on something that pays out the actual signal", minutesAgo: 290 },
      { handle: "deep_value", content: "first week here. holding 50 LOOP. coming up to learn", minutesAgo: 60 },
      { handle: "alex_eth", content: "welcome. the rule is post or fade, no spectators get rich here", minutesAgo: 55 },
    ],
  },
];

async function main() {
  console.log("[seed-demo] starting…");

  const userIdByHandle = new Map<string, number>();

  for (const u of DEMO_USERS) {
    const [existing] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.xHandle, u.xHandle));
    if (existing) {
      userIdByHandle.set(u.xHandle, existing.id);
      continue;
    }
    const [inserted] = await db
      .insert(usersTable)
      .values({
        xHandle: u.xHandle,
        displayName: u.displayName,
        xUserId: `demo:${u.xHandle}`,
      })
      .returning({ id: usersTable.id });
    if (inserted) userIdByHandle.set(u.xHandle, inserted.id);
  }
  console.log(`[seed-demo] users: ${userIdByHandle.size}`);

  for (const g of DEMO_GROUPS) {
    const adminHandle =
      g.members.find((m) => m.role === "admin")?.handle ?? g.members[0]!.handle;
    const adminId = userIdByHandle.get(adminHandle)!;

    let [group] = await db
      .select()
      .from(groupsTable)
      .where(eq(groupsTable.ticker, g.ticker));

    if (!group) {
      const [inserted] = await db
        .insert(groupsTable)
        .values({
          name: g.name,
          ticker: g.ticker,
          description: g.description,
          createdById: adminId,
          status: "live",
          priceUsd: g.priceUsd,
          marketCapUsd: g.marketCapUsd,
          volume24hUsd: g.volume24hUsd,
          lifetimeFeesUsd: g.lifetimeFeesUsd,
          holderCount: g.members.length,
          lastRebalanceAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3),
        })
        .returning();
      group = inserted!;
    }

    for (const m of g.members) {
      const userId = userIdByHandle.get(m.handle)!;
      const [existing] = await db
        .select({ id: groupMembersTable.id })
        .from(groupMembersTable)
        .where(
          and(
            eq(groupMembersTable.groupId, group.id),
            eq(groupMembersTable.userId, userId),
          ),
        );
      if (existing) continue;
      await db.insert(groupMembersTable).values({
        groupId: group.id,
        userId,
        role: m.role ?? "member",
        basisPoints: m.bps,
        lifetimeFeesUsd: m.lifetimeFeesUsd,
      });
    }

    // Skip seeding messages if the group already has any — keeps idempotent.
    const [existingMsg] = await db
      .select({ id: messagesTable.id })
      .from(messagesTable)
      .where(eq(messagesTable.groupId, group.id))
      .limit(1);
    if (existingMsg) {
      console.log(`[seed-demo] $${g.ticker} already has messages, skipping`);
      continue;
    }

    const now = Date.now();
    for (const msg of g.messages) {
      const userId = userIdByHandle.get(msg.handle)!;
      const createdAt = new Date(now - msg.minutesAgo * 60_000);
      await db.insert(messagesTable).values({
        groupId: group.id,
        userId,
        content: msg.content,
        createdAt,
      });
    }
    console.log(`[seed-demo] $${g.ticker} → ${g.messages.length} messages`);
  }

  console.log("[seed-demo] done");
  await pool.end();
}

main().catch((err) => {
  console.error("[seed-demo] failed", err);
  process.exit(1);
});
