import { Link } from "wouter";
import { useGetLeaderboard } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatUsd } from "@/lib/format";
import { Trophy, MessageSquare, Users } from "lucide-react";

export default function Leaderboard() {
  const { data, isLoading } = useGetLeaderboard({ limit: 50 });
  const rows = data?.rows ?? [];

  return (
    <div className="container mx-auto px-4 py-10 max-w-4xl">
      <div className="flex items-center gap-3 mb-2">
        <Trophy className="h-7 w-7 text-primary" />
        <h1 className="text-3xl font-bold font-mono text-glow tracking-tight">LEADERBOARD</h1>
      </div>
      <p className="text-muted-foreground mb-8">
        Top earners across every group. Ranked by lifetime royalties paid out by Bags.
      </p>

      {isLoading ? (
        <div className="space-y-2">
          {Array(8).fill(0).map((_, i) => (
            <div key={i} className="h-16 rounded-md animate-pulse bg-card/50" />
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
              <div className="col-span-4">USER</div>
              <div className="col-span-2 text-right">GROUPS</div>
              <div className="col-span-2 text-right">MSGS</div>
              <div className="col-span-3 text-right">EARNED</div>
            </div>
            {rows.map((row, i) => (
              <div
                key={row.user.id}
                className="grid grid-cols-12 gap-4 px-5 py-4 items-center border-b border-border/20 hover:bg-secondary/30 transition-colors"
              >
                <div className="col-span-1 font-mono text-sm">
                  {i < 3 ? (
                    <span
                      className={
                        i === 0
                          ? "text-primary text-glow"
                          : i === 1
                          ? "text-accent"
                          : "text-muted-foreground"
                      }
                    >
                      #{i + 1}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">#{i + 1}</span>
                  )}
                </div>
                <div className="col-span-4 min-w-0">
                  <div className="font-mono text-sm text-primary truncate">
                    @{row.user.xHandle}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {row.user.displayName}
                  </div>
                </div>
                <div className="col-span-2 text-right font-mono text-sm flex items-center justify-end gap-1">
                  <Users className="h-3 w-3 text-muted-foreground" />
                  {row.groupCount}
                </div>
                <div className="col-span-2 text-right font-mono text-sm flex items-center justify-end gap-1">
                  <MessageSquare className="h-3 w-3 text-muted-foreground" />
                  {row.messageCount}
                </div>
                <div className="col-span-3 text-right">
                  <div className="font-mono text-sm font-bold">
                    {formatUsd(row.totalLifetimeFeesUsd)}
                  </div>
                  {row.topGroup && (
                    <Link href={`/groups/${row.topGroup.id}`}>
                      <span className="text-[10px] font-mono text-accent hover:underline cursor-pointer">
                        ${row.topGroup.ticker}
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
