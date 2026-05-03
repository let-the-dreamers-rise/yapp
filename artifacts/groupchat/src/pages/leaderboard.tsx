import { Link } from "wouter";
import { useGetLeaderboard } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatUsd } from "@/lib/format";
import { Trophy, MessageSquare, Users } from "lucide-react";

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex items-end gap-0.5 h-6 w-16">
      {values.map((v, i) => (
        <div
          key={i}
          className="flex-1 bg-primary/60 rounded-sm min-h-[2px]"
          style={{ height: `${Math.max(8, (v / max) * 100)}%` }}
          title={`${v} msgs`}
        />
      ))}
    </div>
  );
}

function ActivityBar({ share }: { share: number }) {
  const pct = Math.round(share * 100);
  return (
    <div className="space-y-0.5">
      <div className="h-1.5 bg-secondary rounded-full overflow-hidden flex">
        <div
          className="h-full bg-primary"
          style={{ width: `${pct}%` }}
          title={`${pct}% chat activity`}
        />
        <div
          className="h-full bg-accent/60"
          style={{ width: `${100 - pct}%` }}
          title={`${100 - pct}% founder grant`}
        />
      </div>
      <div className="text-[9px] font-mono text-muted-foreground flex justify-between">
        <span className="text-primary">{pct}% chat</span>
        <span className="text-accent">{100 - pct}% founder</span>
      </div>
    </div>
  );
}

export default function Leaderboard() {
  const { data, isLoading } = useGetLeaderboard({ limit: 50 });
  const rows = data?.rows ?? [];

  return (
    <div className="container mx-auto px-4 py-10 max-w-5xl">
      <div className="flex items-center gap-3 mb-2">
        <Trophy className="h-7 w-7 text-primary" />
        <h1 className="text-3xl font-bold font-mono text-glow tracking-tight">LEADERBOARD</h1>
      </div>
      <p className="text-muted-foreground mb-2">
        Top earners across every group. Ranked by lifetime royalties paid out by Bags.
      </p>
      <p className="text-xs text-muted-foreground mb-8 font-mono">
        Each row breaks lifetime fees into <span className="text-primary">chat activity</span> vs{" "}
        <span className="text-accent">founder grant</span>, plus a 7-day message sparkline.
      </p>

      {isLoading ? (
        <div className="space-y-2">
          {Array(8).fill(0).map((_, i) => (
            <div key={i} className="h-20 rounded-md animate-pulse bg-card/50" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card className="bg-card/40 border-dashed border-border/50">
          <CardContent className="p-12 text-center font-mono text-muted-foreground">
            NO EARNERS YET
          </CardContent>
        </Card>
      ) : (
        <Card className="bg-card/40 backdrop-blur border-border/50">
          <CardContent className="p-0">
            <div className="grid grid-cols-12 gap-4 px-5 py-3 border-b border-border/40 text-[10px] font-mono text-muted-foreground tracking-wider">
              <div className="col-span-1">#</div>
              <div className="col-span-3">USER</div>
              <div className="col-span-3">ACTIVITY MIX</div>
              <div className="col-span-1 text-center">7D</div>
              <div className="col-span-1 text-right">MSGS</div>
              <div className="col-span-3 text-right">EARNED</div>
            </div>
            {rows.map((row, i) => (
              <div
                key={row.user.id}
                className="grid grid-cols-12 gap-4 px-5 py-4 items-center border-b border-border/20 hover:bg-secondary/30 transition-colors"
              >
                <div className="col-span-1 font-mono text-sm">
                  <span
                    className={
                      i === 0
                        ? "text-primary text-glow"
                        : i === 1
                        ? "text-accent"
                        : i === 2
                        ? "text-foreground"
                        : "text-muted-foreground"
                    }
                  >
                    #{i + 1}
                  </span>
                </div>
                <div className="col-span-3 min-w-0">
                  <div className="font-mono text-sm text-primary truncate">
                    @{row.user.xHandle}
                  </div>
                  <div className="text-xs text-muted-foreground truncate flex items-center gap-2">
                    <Users className="h-3 w-3" />
                    {row.groupCount} group{row.groupCount === 1 ? "" : "s"}
                  </div>
                </div>
                <div className="col-span-3">
                  <ActivityBar share={row.chatActivityShare} />
                </div>
                <div className="col-span-1 flex justify-center">
                  <Sparkline values={row.sparkline7d} />
                </div>
                <div className="col-span-1 text-right font-mono text-sm flex items-center justify-end gap-1">
                  <MessageSquare className="h-3 w-3 text-muted-foreground" />
                  {row.messageCount}
                </div>
                <div className="col-span-3 text-right">
                  <div className="font-mono text-sm font-bold">
                    {formatUsd(row.totalLifetimeFeesUsd)}
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground">
                    <span className="text-primary">{formatUsd(row.chatFeesUsd)}</span> chat ·{" "}
                    <span className="text-accent">{formatUsd(row.founderFeesUsd)}</span> grant
                  </div>
                  {row.topGroup && (
                    <Link href={`/groups/${row.topGroup.id}`}>
                      <span className="text-[10px] font-mono text-accent hover:underline cursor-pointer">
                        top: ${row.topGroup.ticker}
                      </span>
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
