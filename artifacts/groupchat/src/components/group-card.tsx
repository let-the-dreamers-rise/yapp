import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompactUsd } from "@/lib/format";
import { Users, MessageSquare, TrendingUp, TrendingDown } from "lucide-react";
import type { Group } from "@workspace/api-client-react";

export function GroupCard({ group }: { group: Group }) {
  const change = group.priceChange24h ?? 0;
  const positive = change >= 0;
  return (
    <Link href={`/groups/${group.id}`}>
      <Card className="hover:border-primary/50 transition-colors cursor-pointer bg-card/50 backdrop-blur group border-border/50 h-full flex flex-col">
        <CardContent className="p-5 flex-1 flex flex-col">
          <div className="flex items-start gap-4 mb-4">
            <div className="w-14 h-14 rounded-full bg-secondary flex items-center justify-center font-mono font-bold text-xl border border-border group-hover:border-primary/50 transition-colors overflow-hidden shrink-0">
              {group.imageUrl ? (
                <img src={group.imageUrl} alt={group.ticker} className="w-full h-full object-cover" />
              ) : (
                group.ticker.slice(0, 2)
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1 gap-2">
                <h3 className="font-bold truncate text-lg">${group.ticker}</h3>
                <span className="text-sm font-mono text-primary text-glow">
                  {formatCompactUsd(group.priceUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground line-clamp-1">{group.name}</p>
                <span
                  className={`text-[11px] font-mono flex items-center gap-0.5 ${
                    positive ? "text-primary" : "text-destructive"
                  }`}
                >
                  {positive ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {positive ? "+" : ""}
                  {change.toFixed(2)}%
                </span>
              </div>
            </div>
          </div>

          <div className="mt-auto grid grid-cols-3 gap-2 pt-4 border-t border-border/30">
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground font-mono">MCAP</span>
              <span className="text-sm font-mono font-medium">
                {formatCompactUsd(group.marketCapUsd)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground font-mono">VOL 24H</span>
              <span className="text-sm font-mono font-medium">
                {formatCompactUsd(group.volume24hUsd)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground font-mono">CHATTERS</span>
              <span className="text-sm font-mono flex items-center gap-1">
                <Users className="h-3 w-3 text-muted-foreground" /> {group.memberCount}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 pt-2 text-[10px] font-mono text-muted-foreground">
            <MessageSquare className="h-3 w-3" />
            {group.messageCount24h ?? 0} msgs / 24h
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
