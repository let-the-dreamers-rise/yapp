import { Link, useLocation } from "wouter";
import { useEffect } from "react";
import { useGetMe, useGetMyHoldings } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatUsd, formatCompactUsd, formatBps } from "@/lib/format";
import { Wallet, ArrowRight, Zap } from "lucide-react";

export default function MyHoldings() {
  const { data: me, isLoading: meLoading } = useGetMe();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!meLoading && !me?.user) setLocation("/login");
  }, [meLoading, me, setLocation]);

  const { data, isLoading } = useGetMyHoldings();

  if (!me?.user) {
    return (
      <div className="container mx-auto px-4 py-16 text-center font-mono text-muted-foreground">
        Redirecting to sign in...
      </div>
    );
  }

  const rows = data?.rows ?? [];

  return (
    <div className="container mx-auto px-4 py-10 max-w-5xl">
      <div className="flex items-center gap-3 mb-2">
        <Wallet className="h-7 w-7 text-primary" />
        <h1 className="text-3xl font-bold font-mono text-glow tracking-tight">MY HOLDINGS</h1>
      </div>
      <p className="text-muted-foreground mb-6">
        Every group you hold a slice of, ranked by lifetime royalties earned.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-8">
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-4">
            <div className="text-[10px] font-mono text-muted-foreground tracking-wider">
              LIFETIME EARNED
            </div>
            <div className="text-2xl font-mono font-bold text-glow">
              {formatUsd(data?.totalLifetimeFeesUsd ?? 0)}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-4">
            <div className="text-[10px] font-mono text-muted-foreground tracking-wider">
              GROUPS HELD
            </div>
            <div className="text-2xl font-mono font-bold">{rows.length}</div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-4">
            <div className="text-[10px] font-mono text-muted-foreground tracking-wider">
              X HANDLE
            </div>
            <div className="text-2xl font-mono font-bold text-primary">@{me.user.xHandle}</div>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array(4).fill(0).map((_, i) => (
            <div key={i} className="h-20 rounded-md animate-pulse bg-card/50" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card className="bg-card/40 border-dashed border-border/50">
          <CardContent className="p-12 text-center space-y-4">
            <p className="font-mono text-muted-foreground">YOU DON'T HOLD ANY COINS YET</p>
            <div className="flex items-center justify-center gap-3">
              <Link href="/groups">
                <Button variant="outline" className="font-mono">
                  Browse Markets <ArrowRight className="ml-2 h-3 w-3" />
                </Button>
              </Link>
              <Link href="/groups/new">
                <Button className="font-mono bg-primary text-primary-foreground">
                  <Zap className="mr-2 h-3 w-3" /> Launch Coin
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <Link key={row.group.id} href={`/groups/${row.group.id}`}>
              <Card className="bg-card/40 backdrop-blur border-border/50 hover:border-primary/50 cursor-pointer transition-colors">
                <CardContent className="p-5 flex items-center gap-5">
                  <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center font-mono font-bold border border-border shrink-0 overflow-hidden">
                    {row.group.imageUrl ? (
                      <img
                        src={row.group.imageUrl}
                        alt={row.group.ticker}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      row.group.ticker.slice(0, 2)
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold">${row.group.ticker}</span>
                      {row.role === "admin" && (
                        <span className="text-[9px] font-mono text-accent border border-accent/40 px-1.5 py-0.5 rounded">
                          ADMIN
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{row.group.name}</div>
                  </div>
                  <div className="grid grid-cols-3 gap-6 text-right">
                    <div>
                      <div className="text-[10px] font-mono text-muted-foreground">YOUR BPS</div>
                      <div className="font-mono text-sm font-bold text-primary">
                        {formatBps(row.basisPoints)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-muted-foreground">MCAP</div>
                      <div className="font-mono text-sm">
                        {formatCompactUsd(row.group.marketCapUsd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-muted-foreground">EARNED</div>
                      <div className="font-mono text-sm font-bold">
                        {formatUsd(row.lifetimeFeesUsd)}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
