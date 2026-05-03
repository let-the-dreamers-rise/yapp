import { useEffect, useState } from "react";
import { Link } from "wouter";
import {
  useGetGlobalStats,
  useListGroups,
  useGetFeed,
  useGetLeaderboard,
} from "@workspace/api-client-react";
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
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { GroupCard } from "@/components/group-card";

// Three illustrative members for the live rebalance demo. Numbers shift every
// few seconds to show how the split tracks contribution.
const DEMO_MEMBERS = [
  { handle: "@vitalik", color: "text-primary" },
  { handle: "@toly", color: "text-accent" },
  { handle: "@sbf", color: "text-muted-foreground" },
];

function useRotatingSplits() {
  const presets: number[][] = [
    [4200, 3300, 2000],
    [5100, 2800, 1600],
    [3700, 4100, 1700],
    [4500, 3000, 2000],
    [5800, 2400, 1300],
  ];
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % presets.length), 2800);
    return () => clearInterval(t);
  }, []);
  return presets[idx]!;
}

export default function Home() {
  const { data: stats } = useGetGlobalStats();
  const { data: trendingGroups } = useListGroups({ filter: "trending", limit: 6 });
  const { data: feedItems } = useGetFeed({ limit: 6 });
  const { data: leaderboard } = useGetLeaderboard({ limit: 5 });
  const splits = useRotatingSplits();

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
            <Link href="/groups/new">
              <Button
                size="lg"
                className="h-14 px-8 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow w-full sm:w-auto"
              >
                <Zap className="mr-2 h-5 w-5" /> Launch Coin
              </Button>
            </Link>
            <Link href="/groups">
              <Button size="lg" variant="outline" className="h-14 px-8 text-lg font-mono w-full sm:w-auto">
                Explore Markets <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </motion.div>
        </div>
      </section>

      {/* Stats ticker */}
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
              <div>score = √(messages) × 5</div>
              <div className="pl-12">+ distinctReactors × 1.0</div>
              <div className="pl-12">+ tipsReceivedUsd × 2.0</div>
              <div className="pt-2 text-foreground">
                newBps = 0.7 × (score / totalScore) + 0.3 × (carry)
              </div>
            </div>
          </div>

          <Card className="bg-card/60 backdrop-blur border-primary/30 box-glow">
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="text-xs font-mono text-primary tracking-wider">$DEMO • LIVE</div>
                  <div className="text-sm text-muted-foreground">Watch the split rebalance</div>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-mono text-primary">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse-green" />
                  REBALANCING
                </div>
              </div>
              <div className="space-y-4">
                {DEMO_MEMBERS.map((m, i) => {
                  const bps = splits[i]!;
                  return (
                    <div key={m.handle}>
                      <div className="flex items-center justify-between mb-1.5 text-sm">
                        <span className={`font-mono ${m.color}`}>{m.handle}</span>
                        <AnimatePresence mode="wait">
                          <motion.span
                            key={bps}
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 4 }}
                            className="font-mono font-bold text-foreground"
                          >
                            {formatBps(bps)}
                          </motion.span>
                        </AnimatePresence>
                      </div>
                      <div className="h-2 bg-secondary rounded-full overflow-hidden">
                        <motion.div
                          className={`h-full rounded-full ${
                            i === 0
                              ? "bg-primary"
                              : i === 1
                              ? "bg-accent"
                              : "bg-muted-foreground"
                          }`}
                          initial={{ width: 0 }}
                          animate={{ width: `${(bps / 10000) * 100}%` }}
                          transition={{ duration: 1.6, ease: "easeInOut" }}
                        />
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
        </div>
      </section>

      {/* How it works */}
      <section className="container mx-auto px-4 max-w-6xl">
        <h2 className="text-2xl font-bold font-mono text-glow mb-6">HOW IT WORKS</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              n: "01",
              title: "Launch a coin in 30 seconds",
              body: "We call Bags createTokenInfo + createFeeShareConfiguration with your founders' splits. The token lists immediately and the chat unlocks.",
            },
            {
              n: "02",
              title: "Holders chat. Tips ride the coin.",
              body: "Only token holders can post. Tip a great take in $TICKER and it lands in their wallet. Reactions from distinct holders bump the author's score.",
            },
            {
              n: "03",
              title: "Sunday 00:00 UTC: rebalance",
              body: "We push new royalty splits on-chain. Lurkers fade, posters rise. The GROUPCHAT partner key always earns 500 BPS — that's how the protocol scales.",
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
            <GroupCard key={g.id} group={g} />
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
                    <div>
                      <div className="font-mono text-sm text-primary truncate">
                        @{row.user.xHandle}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {row.groupCount} group{row.groupCount === 1 ? "" : "s"} ·{" "}
                        {row.messageCount} msgs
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
            <Link href="/groups/new">
              <Button
                size="lg"
                className="h-14 px-10 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
              >
                <Zap className="mr-2 h-5 w-5" /> Launch Your Coin
              </Button>
            </Link>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
