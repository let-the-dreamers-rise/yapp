import { useGetFeed } from "@workspace/api-client-react";
import { Link } from "wouter";
import { formatUsd } from "@/lib/format";
import { Zap, Coins, TrendingUp, Activity, Terminal } from "lucide-react";

export default function Feed() {
  const { data: feed, isLoading } = useGetFeed({ limit: 50 });

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <div className="mb-8 border-b border-border/50 pb-6">
        <h1 className="text-3xl font-bold font-mono tracking-tight text-glow flex items-center gap-3">
          <Activity className="h-8 w-8 text-primary" />
          GLOBAL FEED
        </h1>
        <p className="text-muted-foreground font-mono mt-2">Live stream of all protocol activity.</p>
      </div>

      <div className="relative">
        <div className="absolute left-6 top-0 bottom-0 w-px bg-border/50" />
        
        <div className="space-y-6">
          {isLoading ? (
            Array(10).fill(0).map((_, i) => (
              <div key={i} className="flex gap-4 ml-2">
                <div className="w-8 h-8 rounded-full bg-secondary animate-pulse z-10 shrink-0" />
                <div className="h-20 bg-card/50 animate-pulse rounded-lg w-full" />
              </div>
            ))
          ) : feed?.map((item) => {
            const Icon = 
              item.kind === 'launch' ? Zap :
              item.kind === 'tip' ? Coins :
              item.kind === 'rebalance' ? TrendingUp :
              Activity;
              
            const colorClass = 
              item.kind === 'launch' ? 'text-primary bg-primary/10 border-primary/20' :
              item.kind === 'tip' ? 'text-yellow-500 bg-yellow-500/10 border-yellow-500/20' :
              item.kind === 'rebalance' ? 'text-accent bg-accent/10 border-accent/20' :
              'text-blue-500 bg-blue-500/10 border-blue-500/20';

            return (
              <div key={item.id} className="flex gap-4 ml-2 group">
                <div className={`w-8 h-8 rounded-full border flex items-center justify-center z-10 shrink-0 mt-1 transition-transform group-hover:scale-110 ${colorClass}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="bg-card/40 backdrop-blur border border-border/50 rounded-lg p-4 flex-1 hover:border-primary/30 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                    <div className="font-mono text-sm flex items-center gap-2 flex-wrap">
                      <span className="font-bold">{item.actor.xHandle}</span>
                      <span className="text-muted-foreground text-xs">IN</span>
                      <Link href={`/groups/${item.group.id}`} className="text-primary hover:underline bg-primary/10 px-1.5 rounded">
                        ${item.group.ticker}
                      </Link>
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  
                  <div className="text-foreground">
                    {item.summary}
                  </div>
                  
                  {item.amountUsd && (
                    <div className="mt-3 font-mono text-sm font-bold text-yellow-500 flex items-center gap-1">
                      <Coins className="h-3 w-3" /> +{formatUsd(item.amountUsd)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
