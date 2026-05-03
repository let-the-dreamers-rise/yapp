import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompactUsd } from "@/lib/format";
import { Users, MessageSquare, TrendingUp, TrendingDown, ShieldCheck, Coins } from "lucide-react";
import type { Group } from "@workspace/api-client-react";
import { objectPathToUrl } from "@/lib/upload";

export function GroupCard({
  group,
  isHolder = false,
}: {
  group: Group;
  isHolder?: boolean;
}) {
  const change = group.priceChange24h ?? 0;
  const positive = change >= 0;
  // Activity bar is messages-per-day saturating at 50.
  const msg24 = group.messageCount24h ?? 0;
  const activityPct = Math.min(100, Math.round((msg24 / 50) * 100));

  return (
    <Link href={`/groups/${group.id}`}>
      <Card className="hover:border-primary/50 transition-colors cursor-pointer bg-card/50 backdrop-blur group border-border/50 h-full flex flex-col relative">
        {isHolder && (
          <span className="absolute top-3 right-3 text-[9px] font-mono text-primary border border-primary/40 px-1.5 py-0.5 rounded flex items-center gap-1 bg-primary/10">
            <ShieldCheck className="h-2.5 w-2.5" /> HOLDER
          </span>
        )}
        <CardContent className="p-5 flex-1 flex flex-col">
          <div className="flex items-start gap-4 mb-4">
            <div className="w-14 h-14 rounded-full bg-secondary flex items-center justify-center font-mono font-bold text-xl border border-border group-hover:border-primary/50 transition-colors overflow-hidden shrink-0">
              {group.imageUrl ? (
                <img src={objectPathToUrl(group.imageUrl) || group.imageUrl} alt={group.ticker} className="w-full h-full object-cover" />
              ) : (
                group.ticker.slice(0, 2)
              )}
            </div>
            <div className="flex-1 min-w-0 pr-12">
              <div className="flex items-center justify-between mb-1 gap-2">
                <h3 className="font-bold truncate text-lg">${group.ticker}</h3>
                <span className="text-sm font-mono text-primary text-glow">
                  {formatCompactUsd(group.priceUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground line-clamp-1">{group.name}</p>
                <span
                  className={`text-[11px] font-mono flex items-center gap-0.5 shrink-0 ${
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

          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border/30 text-xs font-mono">
            <div>
              <div className="text-[10px] text-muted-foreground">MCAP</div>
              <div className="font-medium">{formatCompactUsd(group.marketCapUsd)}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">VOL 24H</div>
              <div className="font-medium">{formatCompactUsd(group.volume24hUsd)}</div>
            </div>
            <div className="flex flex-col">
              <div className="text-[10px] text-muted-foreground">HOLDERS</div>
              <div className="font-medium flex items-center gap-1">
                <Users className="h-3 w-3 text-muted-foreground" />
                {group.holderCount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">LIFETIME FEES</div>
              <div className="font-medium flex items-center gap-1">
                <Coins className="h-3 w-3 text-muted-foreground" />
                {formatCompactUsd(group.lifetimeFeesUsd)}
              </div>
            </div>
          </div>

          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
              <span className="flex items-center gap-1">
                <MessageSquare className="h-2.5 w-2.5" />
                ACTIVITY · {msg24} msgs/24h
              </span>
              <span>{group.memberCount} chatters</span>
            </div>
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all"
                style={{ width: `${activityPct}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
