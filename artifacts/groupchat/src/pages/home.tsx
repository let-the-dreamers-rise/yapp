import { useGetGlobalStats, useListGroups, useGetFeed } from "@workspace/api-client-react";
import { Link } from "wouter";
import { formatUsd, formatCompactUsd, formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Activity, Zap, TrendingUp, Users, Coins } from "lucide-react";
import { motion } from "framer-motion";

export default function Home() {
  const { data: stats, isLoading: statsLoading } = useGetGlobalStats();
  const { data: trendingGroups, isLoading: groupsLoading } = useListGroups({ filter: "trending", limit: 6 });
  const { data: feedItems, isLoading: feedLoading } = useGetFeed({ limit: 8 });

  return (
    <div className="flex flex-col gap-12 pb-24">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-24 pb-16 px-4">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsla(var(--primary)/0.15)_0%,transparent_70%)] pointer-events-none" />
        <div className="container mx-auto max-w-6xl text-center space-y-8 relative z-10">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-sm font-mono"
          >
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse-green" />
            LIVE ON BAGS
          </motion.div>
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-5xl md:text-7xl font-bold tracking-tighter"
          >
            THE <span className="text-primary text-glow">COIN</span> IS THE <span className="text-accent text-glow-accent">CHAT</span>
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto"
          >
            Token-gated groups backed by tradeable assets. Every message can be tipped. 
            Royalties rebalance weekly based on your participation.
          </motion.p>
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <Link href="/groups/new">
              <Button size="lg" className="h-14 px-8 text-lg font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow w-full sm:w-auto">
                <Zap className="mr-2 h-5 w-5" />
                Launch Coin
              </Button>
            </Link>
            <Link href="/groups">
              <Button size="lg" variant="outline" className="h-14 px-8 text-lg font-mono w-full sm:w-auto">
                Explore Markets
              </Button>
            </Link>
          </motion.div>
          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
            className="text-sm text-muted-foreground font-mono"
          >
            PROTOCOL FEE: 500 BPS (5%)
          </motion.p>
        </div>
      </section>

      {/* Global Stats */}
      <section className="container mx-auto px-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "TOTAL VOLUME", value: formatUsd(stats?.totalVolumeUsd), icon: TrendingUp },
            { label: "FEES PAID", value: formatUsd(stats?.totalFeesPaidUsd), icon: Coins },
            { label: "TOTAL GROUPS", value: formatNumber(stats?.totalGroups), icon: Users },
            { label: "24H LAUNCHES", value: formatNumber(stats?.groupsLaunched24h), icon: Zap },
          ].map((stat, i) => (
            <Card key={i} className="bg-card/50 backdrop-blur border-border/50">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground font-mono">{stat.label}</CardTitle>
                <stat.icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold font-mono">{statsLoading ? "-" : stat.value}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="container mx-auto px-4 grid md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <TrendingUp className="text-primary" />
              Trending Markets
            </h2>
            <Link href="/groups?filter=trending" className="text-sm text-primary hover:underline font-mono">
              VIEW ALL
            </Link>
          </div>
          
          <div className="grid sm:grid-cols-2 gap-4">
            {groupsLoading ? (
              Array(4).fill(0).map((_, i) => (
                <Card key={i} className="h-32 animate-pulse bg-card/50" />
              ))
            ) : trendingGroups?.map((group) => (
              <Link key={group.id} href={`/groups/${group.id}`}>
                <Card className="hover:border-primary/50 transition-colors cursor-pointer bg-card/50 backdrop-blur group">
                  <CardContent className="p-4 flex gap-4">
                    <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center font-mono font-bold text-lg border border-border group-hover:border-primary/50 transition-colors overflow-hidden">
                      {group.imageUrl ? (
                        <img src={group.imageUrl} alt={group.ticker} className="w-full h-full object-cover" />
                      ) : (
                        group.ticker.slice(0, 2)
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="font-bold truncate text-lg">${group.ticker}</h3>
                        <span className="text-sm font-mono text-primary">{formatCompactUsd(group.priceUsd)}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono">
                        <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {group.memberCount}</span>
                        <span>MCAP: {formatCompactUsd(group.marketCapUsd)}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="text-accent" />
            Live Feed
          </h2>
          <Card className="bg-card/50 backdrop-blur border-border/50 h-[400px] overflow-hidden flex flex-col">
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {feedLoading ? (
                Array(5).fill(0).map((_, i) => (
                  <div key={i} className="h-16 animate-pulse bg-secondary/50 rounded-md" />
                ))
              ) : feedItems?.map((item) => (
                <div key={item.id} className="flex gap-3 items-start text-sm border-b border-border/50 pb-4 last:border-0 last:pb-0">
                  <div className="mt-1">
                    {item.kind === 'launch' && <Zap className="h-4 w-4 text-primary" />}
                    {item.kind === 'tip' && <Coins className="h-4 w-4 text-yellow-500" />}
                    {item.kind === 'rebalance' && <TrendingUp className="h-4 w-4 text-accent" />}
                    {item.kind === 'message' && <Activity className="h-4 w-4 text-blue-500" />}
                  </div>
                  <div>
                    <div className="text-muted-foreground mb-1">
                      <span className="font-mono text-foreground">{item.actor.xHandle}</span> in{" "}
                      <Link href={`/groups/${item.group.id}`} className="text-primary hover:underline font-mono">
                        ${item.group.ticker}
                      </Link>
                    </div>
                    <div className="text-foreground">{item.summary}</div>
                    {item.amountUsd && (
                      <div className="text-xs font-mono text-yellow-500 mt-1">+{formatUsd(item.amountUsd)}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
