import { Link } from "wouter";
import {
  useGetGlobalStats,
  getGetGlobalStatsQueryKey,
  useListGroups,
  useGetFeed,
  useGetLeaderboard,
  useGetGroupActivity,
  getGetGroupActivityQueryKey,
  useGetMe,
} from "@workspace/api-client-react";
import type { ActivitySnapshot } from "@workspace/api-client-react";
import { formatUsd, formatCompactUsd, formatNumber, formatBps } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Activity,
  Zap,
  TrendingUp,
  Users,
  Coins,
  ArrowRight,
  MessageSquare,
  Trophy,
  Shuffle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { GroupCard } from "@/components/group-card";

const PALETTE = ["bg-primary", "bg-accent", "bg-blue-400", "bg-yellow-400", "bg-pink-400"];

function LiveRebalanceCard({ activity }: { activity: ActivitySnapshot | undefined }) {
  const rows = (activity?.rows ?? [])
    .slice()
    .sort((a, b) => b.projectedBasisPoints - a.projectedBasisPoints)
    .slice(0, 4);

  return (
    <Card className="bg-card/60 backdrop-blur border-primary/30 box-glow">
      <CardContent className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-xs font-mono text-primary tracking-wider">
              LIVE • from a real group
            </div>
            <div className="text-sm text-muted-foreground">
              Projected royalty splits this week
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono text-primary">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse-green" />
            POLLING 5s
          </div>
        </div>
        <div className="space-y-4">
          {rows.length === 0 && (
            <p className="text-sm text-muted-foreground font-mono">Loading split...</p>
          )}
          {rows.map((row, i) => {
            const delta = row.delta;
            return (
              <div key={row.user.id}>
                <div className="flex items-center justify-between mb-1.5 text-sm">
                  <span className={`font-mono truncate pr-2 text-foreground`}>
                    @{row.user.xHandle}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[10px] font-mono ${
                        delta > 0
                          ? "text-primary"
                          : delta < 0
                          ? "text-destructive"
                          : "text-muted-foreground"
                      }`}
                    >
                      {delta > 0 ? "+" : ""}
                      {delta} bps
                    </span>
                    <AnimatePresence mode="wait">
                      <motion.span
                        key={row.projectedBasisPoints}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 4 }}
                        className="font-mono font-bold text-foreground w-16 text-right"
                      >
                        {formatBps(row.projectedBasisPoints)}
                      </motion.span>
                    </AnimatePresence>
                  </div>
                </div>
                <div className="h-2 bg-secondary rounded-full overflow-hidden">
                  <motion.div
                    className={`h-full rounded-full ${PALETTE[i % PALETTE.length]}`}
                    initial={false}
                    animate={{ width: `${(row.projectedBasisPoints / 10000) * 100}%` }}
                    transition={{ duration: 1.2, ease: "easeInOut" }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mt-1">
                  <span>
                    {row.messages} msgs · {row.reactionsReceived} reactors · ${row.tipsReceivedUsd.toFixed(2)} tipped
                  </span>
                  <span>score {row.score.toFixed(1)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-5 pt-4 border-t border-border/40 flex items-center justify-between text-xs font-mono">
          <span className="text-muted-foreground">PROTOCOL FEE</span>
          <span className="text-primary text-glow">500 BPS → GROUPCHAT</span>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Home() {
  const { data: me } = useGetMe();
  const isSignedIn = !!me?.user;
  const { data: stats } = useGetGlobalStats({
    query: { queryKey: getGetGlobalStatsQueryKey(), refetchInterval: 10000 },
  });
  const { data: trendingGroups } = useListGroups({ filter: "trending", limit: 6 });
  const { data: feedItems } = useGetFeed({ limit: 6 });
  const { data: leaderboard } = useGetLeaderboard({ limit: 5 });
  const { data: mineGroups } = useListGroups({ filter: "mine" });
  const heldIds = new Set((mineGroups ?? []).map((g) => g.id));
  const liveGroup = trendingGroups?.[0];
  const liveGroupId = liveGroup?.id ?? null;
  const liveTicker = liveGroup?.ticker;
  const { data: liveActivity } = useGetGroupActivity(liveGroupId ?? 0, {
    query: {
      queryKey: getGetGroupActivityQueryKey(liveGroupId ?? 0),
      enabled: !!liveGroupId,
      refetchInterval: 5000,
    },
  });

  // Build "How It Works" step 02 from real numbers in the live group.
  const topActor = (liveActivity?.rows ?? [])
    .slice()
    .sort((a, b) => b.score - a.score)[0];
  const topTotal = (liveActivity?.rows ?? []).reduce((s, r) => s + r.score, 0);
  const step02LiveBody =
    topActor && topTotal > 0 && liveTicker
      ? `Live from $${liveTicker}: @${topActor.user.xHandle} sent ${topActor.messages} msgs, drew ${topActor.reactionsReceived} distinct reactors, received $${topActor.tipsReceivedUsd.toFixed(2)} in tips. Score = ${topActor.score.toFixed(1)} of ${topTotal.toFixed(1)} group total → projected ${topActor.projectedBasisPoints} bps next rebalance (${topActor.delta >= 0 ? "+" : ""}${topActor.delta} from current).`
      : "Send 10 msgs in a week → √10 × 5 = 16 score. 5 distinct reactors → +5. $20 tips received → +40. With 0.7 weight on activity and 0.3 on carry, your new royalty share lands ~285 bps next Sunday.";

  return (
    <div className="flex flex-col gap-16 pb-24">
      {/* Hero */}
      <section className="relative overflow-hidden pt-20 pb-8 px-4">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsla(var(--primary)/0.18)_0%,transparent_70%)] pointer-events-none" />
        <div className="container mx-auto max-w-6xl text-center space-y-7 relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-mono"
          >
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse-green" />
            LIVE ON BAGS — 500 BPS PARTNER FEE
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-5xl md:text-7xl font-bold tracking-tighter"
          >
            THE <span className="text-primary text-glow">CHAT</span> IS THE{" "}
            <span className="text-accent text-glow-accent">CAP TABLE</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-lg md:text-xl text-muted-foreground max-w-3xl mx-auto"
          >
            Every group launches a real Bags coin. Hold the coin to chat. Royalty
            splits rebalance weekly toward whoever actually shows up — measured in
            messages, distinct reactors, and tips received.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            {isSignedIn ? (
              <Link href="/groups/new">
                <Button
                  size="lg"
                  className="h-14 px-8 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow w-full sm:w-auto"
                >
                  <Zap className="mr-2 h-5 w-5" /> Launch Coin
                </Button>
              </Link>
            ) : (
              <Link href="/login">
                <Button
                  size="lg"
                  className="h-14 px-8 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow w-full sm:w-auto"
                >
                  <Sparkles className="mr-2 h-5 w-5" /> Connect with X
                </Button>
              </Link>
            )}
            <Link href="/groups">
              <Button size="lg" variant="outline" className="h-14 px-8 text-lg font-mono w-full sm:w-auto">
                Explore Markets <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </motion.div>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3 text-[11px] font-mono text-muted-foreground"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3 w-3 text-primary" /> On-chain verified holders
            </span>
            <span className="flex items-center gap-1.5">
              <Coins className="h-3 w-3 text-primary" /> Real Bags coin per group
            </span>
            <span className="flex items-center gap-1.5">
              <Shuffle className="h-3 w-3 text-primary" /> Weekly auto-rebalance
            </span>
            <span className="flex items-center gap-1.5">
              <Activity className="h-3 w-3 text-primary" /> 500 bps protocol fee
            </span>
          </motion.div>
        </div>
      </section>

      {/* Stats ticker — refetches every 10s */}
      <section className="container mx-auto px-4">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "TOTAL VOLUME", value: formatCompactUsd(stats?.totalVolumeUsd), icon: TrendingUp },
            { label: "FEES PAID", value: formatCompactUsd(stats?.totalFeesPaidUsd), icon: Coins },
            {
              label: "REDISTRIBUTED / WK",
              value: formatCompactUsd(stats?.weeklyFeesRedistributedUsd),
              icon: Shuffle,
            },
            { label: "MESSAGES", value: formatNumber(stats?.totalMessages), icon: MessageSquare },
            { label: "GROUPS", value: formatNumber(stats?.totalGroups), icon: Users },
          ].map((stat) => (
            <Card key={stat.label} className="bg-card/40 backdrop-blur border-border/50">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-mono text-muted-foreground tracking-wider">
                    {stat.label}
                  </span>
                  <stat.icon className="h-3 w-3 text-primary" />
                </div>
                <div className="text-xl font-mono font-bold text-glow">{stat.value}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Live rebalance demo */}
      <section className="container mx-auto px-4 max-w-6xl">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <div className="flex flex-col justify-center">
            <span className="text-xs font-mono text-primary mb-2">THE EDGE</span>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">
              Royalties follow the people who <span className="text-primary text-glow">do the work</span>.
            </h2>
            <p className="text-muted-foreground mb-4">
              Friend.tech paid early holders. We pay the people who actually show up.
              Every Sunday at 00:00 UTC, GROUPCHAT reads the on-chain activity log and
              calls Bags <code className="font-mono text-primary">updateFeeShare</code>{" "}
              on every group. No vote, no admin discretion — just the formula.
            </p>
            <div className="font-mono text-sm bg-card/50 border border-border/50 rounded-md p-4 text-muted-foreground space-y-1">
              <div>score = √(min(messages, 10/hr)) × 5</div>
              <div className="pl-12">+ distinctReactors × 1.0</div>
              <div className="pl-12">+ tipsReceivedUsd × 2.0</div>
              <div className="pt-2 text-foreground">
                newBps = 0.7 × (score / totalScore) + 0.3 × (carry)
              </div>
              <div className="pt-2 text-[11px]">
                Anti-spam: only 10 msgs/hour count. Reactions de-dupe per reactor.
              </div>
            </div>
          </div>

          <LiveRebalanceCard activity={liveActivity} />
        </div>
        {liveTicker && (
          <p className="text-xs font-mono text-muted-foreground text-right mt-2">
            Showing $${liveTicker} → polled from /api/groups/{liveGroupId}/activity every 5s
          </p>
        )}
      </section>

      {/* How it works — concrete numbers */}
      <section className="container mx-auto px-4 max-w-6xl">
        <h2 className="text-2xl font-bold font-mono text-glow mb-6">HOW IT WORKS</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              n: "01",
              title: "Launch a coin in 30 seconds",
              body: "Bags createTokenInfo + createFeeShareConfiguration with your founders' splits. Initial split example: 4× founders at 2,375 bps each + 500 bps to GROUPCHAT = 10,000 bps.",
            },
            {
              n: "02",
              title: "Send a message → score → bps",
              body: step02LiveBody,
            },
            {
              n: "03",
              title: "Sunday 00:00 UTC: rebalance",
              body: "We push new royalty splits on-chain via Bags admin updateFeeShare. Lurkers fade, posters rise. The GROUPCHAT partner key always earns 500 BPS — that's how the protocol scales without per-launch fees.",
            },
          ].map((step) => (
            <Card key={step.n} className="bg-card/40 backdrop-blur border-border/50">
              <CardContent className="p-6 space-y-2">
                <div className="text-3xl font-mono text-primary text-glow">{step.n}</div>
                <div className="font-bold">{step.title}</div>
                <p className="text-sm text-muted-foreground">{step.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Trending markets */}
      <section className="container mx-auto px-4 max-w-6xl">
        <div className="flex items-end justify-between mb-4">
          <div>
            <h2 className="text-2xl font-bold font-mono text-glow">TRENDING MARKETS</h2>
            <p className="text-sm text-muted-foreground">Top groups by 24h volume</p>
          </div>
          <Link href="/groups">
            <Button variant="ghost" size="sm" className="font-mono text-xs">
              See all <ArrowRight className="ml-1 h-3 w-3" />
            </Button>
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trendingGroups?.slice(0, 6).map((g) => (
            <GroupCard key={g.id} group={g} isHolder={heldIds.has(g.id)} />
          ))}
        </div>
      </section>

      {/* Leaderboard preview + live feed */}
      <section className="container mx-auto px-4 max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card/40 backdrop-blur border-border/50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-primary" />
                <h3 className="font-bold font-mono text-glow">TOP EARNERS</h3>
              </div>
              <Link href="/leaderboard">
                <Button variant="ghost" size="sm" className="font-mono text-xs">
                  Full board <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              </Link>
            </div>
            <div className="space-y-2">
              {leaderboard?.rows.slice(0, 5).map((row, i) => (
                <div
                  key={row.user.id}
                  className="flex items-center justify-between p-2.5 rounded-md bg-secondary/40 border border-border/30"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono text-muted-foreground w-5">
                      #{i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-mono text-sm text-primary truncate">
                        @{row.user.xHandle}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {row.groupCount} groups · {row.messageCount} msgs · {Math.round(row.chatActivityShare * 100)}% activity
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm text-foreground">
                      {formatUsd(row.totalLifetimeFeesUsd)}
                    </div>
                    {row.topGroup && (
                      <div className="text-[10px] font-mono text-accent">
                        ${row.topGroup.ticker}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {!leaderboard?.rows.length && (
                <p className="text-sm text-muted-foreground font-mono">No earners yet.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/40 backdrop-blur border-border/50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <h3 className="font-bold font-mono text-glow">LIVE FEED</h3>
              </div>
              <Link href="/feed">
                <Button variant="ghost" size="sm" className="font-mono text-xs">
                  Full feed <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              </Link>
            </div>
            <div className="space-y-2">
              {feedItems?.slice(0, 6).map((item) => (
                <Link key={item.id} href={`/groups/${item.group.id}`}>
                  <div className="flex items-center gap-3 p-2.5 rounded-md bg-secondary/40 border border-border/30 hover:border-primary/40 transition-colors cursor-pointer">
                    <div className="w-8 h-8 rounded bg-secondary flex items-center justify-center font-mono text-xs shrink-0">
                      {item.group.ticker.slice(0, 2)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate">{item.summary}</div>
                      <div className="text-[10px] font-mono text-muted-foreground">
                        ${item.group.ticker} · {item.kind.toUpperCase()}
                      </div>
                    </div>
                    {item.amountUsd != null && item.amountUsd > 0 && (
                      <div className="text-xs font-mono text-primary shrink-0">
                        {formatCompactUsd(item.amountUsd)}
                      </div>
                    )}
                  </div>
                </Link>
              ))}
              {!feedItems?.length && (
                <p className="text-sm text-muted-foreground font-mono">No activity yet.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Final CTA */}
      <section className="container mx-auto px-4 max-w-4xl">
        <Card className="bg-gradient-to-br from-primary/10 via-card/60 to-accent/10 border-primary/30 box-glow">
          <CardContent className="p-10 text-center space-y-5">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
              Stop renting attention. <span className="text-primary text-glow">Own it.</span>
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Spin up a group coin in 30 seconds. Your Discord becomes a tradeable
              asset that pays your most active members every week.
            </p>
            {isSignedIn ? (
              <Link href="/groups/new">
                <Button
                  size="lg"
                  className="h-14 px-10 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
                >
                  <Zap className="mr-2 h-5 w-5" /> Launch Your Coin
                </Button>
              </Link>
            ) : (
              <Link href="/login">
                <Button
                  size="lg"
                  className="h-14 px-10 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
                >
                  <Sparkles className="mr-2 h-5 w-5" /> Connect with X to Launch
                </Button>
              </Link>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
