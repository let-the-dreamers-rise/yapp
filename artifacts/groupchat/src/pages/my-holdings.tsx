import { Link, useLocation } from "wouter";
import { useEffect, useState } from "react";
import { useGetMe, useGetMyHoldings, getGetMyHoldingsQueryKey, useBuildSell, useConfirmSell } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatUsd, formatCompactUsd, formatBps } from "@/lib/format";
import { Wallet, ArrowRight, Zap, TrendingUp, TrendingDown } from "lucide-react";
import { WalletLinkCard } from "@/components/wallet-link-card";
import { SellSheet } from "@/components/buy-sell-sheet";
import { TxLifecycleDialog, useTxLifecycle } from "@/components/tx-lifecycle-dialog";
import { detectWallet, signAndSendBase64Tx } from "@/lib/solana-wallet";
import { toast } from "sonner";

export default function MyHoldings() {
  const { data: me, isLoading: meLoading } = useGetMe();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!meLoading && !me?.user) setLocation("/login");
  }, [meLoading, me, setLocation]);

  const { data, isLoading } = useGetMyHoldings();
  const queryClient = useQueryClient();
  const buildSell = useBuildSell();
  const confirmSell = useConfirmSell();
  const tx = useTxLifecycle();
  const [sellTarget, setSellTarget] = useState<{ id: number; ticker: string } | null>(null);

  const handleSellConfirmed = async (tokenAmount: number, slippageBps: number) => {
    if (!sellTarget) return;
    const groupId = sellTarget.id;
    const ticker = sellTarget.ticker;
    setSellTarget(null);
    tx.start();
    tx.setStage("building");
    let built;
    try {
      built = await buildSell.mutateAsync({ id: groupId, data: { tokenAmount, slippageBps } });
    } catch (err) {
      tx.fail(err instanceof Error ? err.message : "Build failed");
      return;
    }
    tx.setMode(built.mode === "live" ? "live" : "demo");

    let signature: string;
    if (built.mode === "demo") {
      signature = built.demoSignature || `demo-${Date.now()}`;
      if (built.reason) toast.message(`Sell $${ticker} (demo)`, { description: built.reason });
    } else {
      if (!built.txBase64) { tx.fail("Server returned no transaction"); return; }
      const wallet = detectWallet();
      if (!wallet) { tx.fail("No Solana wallet detected"); return; }
      tx.setStage("awaiting-signature");
      try {
        signature = await signAndSendBase64Tx(wallet.provider, built.txBase64);
      } catch (err) {
        tx.fail(err instanceof Error ? err.message : "Wallet rejected");
        return;
      }
      tx.setStage("broadcasting");
      tx.setTxSignature(signature);
    }
    tx.setStage("confirming");
    try {
      const r = await confirmSell.mutateAsync({ id: groupId, data: { txSignature: signature } });
      tx.setTxSignature(r.txSignature);
      tx.setStage("success");
      queryClient.invalidateQueries({ queryKey: getGetMyHoldingsQueryKey() });
    } catch (err) {
      tx.fail(err instanceof Error ? err.message : "Confirm failed");
    }
  };

  if (!me?.user) {
    return (
      <div className="container mx-auto px-4 py-16 text-center font-mono text-muted-foreground">
        Redirecting to sign in...
      </div>
    );
  }

  const rows = data?.rows ?? [];
  const totalProjectedDelta = rows.reduce((s, r) => s + r.projectedDelta, 0);

  return (
    <div className="container mx-auto px-4 py-10 max-w-6xl">
      <div className="flex items-center gap-3 mb-2">
        <Wallet className="h-7 w-7 text-primary" />
        <h1 className="text-3xl font-bold font-mono text-glow tracking-tight">MY HOLDINGS</h1>
      </div>
      <p className="text-muted-foreground mb-6">
        Every group you hold a slice of, with this week's projected royalty rebalance.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-8">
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
              NET BPS THIS WEEK
            </div>
            <div
              className={`text-2xl font-mono font-bold ${
                totalProjectedDelta > 0
                  ? "text-primary"
                  : totalProjectedDelta < 0
                  ? "text-destructive"
                  : ""
              }`}
            >
              {totalProjectedDelta > 0 ? "+" : ""}
              {totalProjectedDelta}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-4">
            <div className="text-[10px] font-mono text-muted-foreground tracking-wider">
              X HANDLE
            </div>
            <div className="text-xl font-mono font-bold text-primary truncate">
              @{me.user.xHandle}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mb-8">
        <WalletLinkCard user={me.user} />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array(4).fill(0).map((_, i) => (
            <div key={i} className="h-24 rounded-md animate-pulse bg-card/50" />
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
          {rows.map((row) => {
            const positive = row.projectedDelta > 0;
            const negative = row.projectedDelta < 0;
            const projPct = (row.projectedBasisPoints / 10000) * 100;
            const curPct = (row.basisPoints / 10000) * 100;
            return (
              <Card key={row.group.id} className="bg-card/40 backdrop-blur border-border/50 hover:border-primary/50 transition-colors">
                <CardContent className="p-5">
                  <div className="flex items-center justify-end gap-2 mb-2">
                    <Link href={`/groups/${row.group.id}`}>
                      <Button variant="ghost" size="sm" className="font-mono text-[10px] h-7">OPEN ROOM</Button>
                    </Link>
                    {row.role !== "admin" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="font-mono text-[10px] h-7 border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                        onClick={() => setSellTarget({ id: row.group.id, ticker: row.group.ticker })}
                      >
                        SELL
                      </Button>
                    )}
                  </div>
                    <div className="flex items-center gap-5 mb-3">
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
                        <div className="text-xs text-muted-foreground truncate">
                          {row.group.name}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-6 text-right">
                        <div>
                          <div className="text-[10px] font-mono text-muted-foreground">CURRENT BPS</div>
                          <div className="font-mono text-sm">{formatBps(row.basisPoints)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono text-muted-foreground">PROJECTED</div>
                          <div
                            className={`font-mono text-sm font-bold flex items-center justify-end gap-1 ${
                              positive ? "text-primary" : negative ? "text-destructive" : ""
                            }`}
                          >
                            {positive ? (
                              <TrendingUp className="h-3 w-3" />
                            ) : negative ? (
                              <TrendingDown className="h-3 w-3" />
                            ) : null}
                            {formatBps(row.projectedBasisPoints)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono text-muted-foreground">WEEKLY SCORE</div>
                          <div className="font-mono text-sm">{row.weeklyActivityScore.toFixed(1)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono text-muted-foreground">EARNED</div>
                          <div className="font-mono text-sm font-bold">
                            {formatUsd(row.lifetimeFeesUsd)}
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground">
                            mcap {formatCompactUsd(row.group.marketCapUsd)}
                          </div>
                        </div>
                      </div>
                    </div>
                    {/* Current vs projected bar */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-mono text-muted-foreground flex justify-between">
                        <span>CURRENT</span>
                        <span>PROJECTED NEXT REBALANCE</span>
                      </div>
                      <div className="relative h-2 bg-secondary rounded-full overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 bg-muted-foreground/40"
                          style={{ width: `${curPct}%` }}
                        />
                        <div
                          className={`absolute inset-y-0 left-0 ${
                            positive ? "bg-primary" : negative ? "bg-destructive" : "bg-accent"
                          } opacity-80`}
                          style={{ width: `${projPct}%` }}
                        />
                      </div>
                    </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <SellSheet
        open={!!sellTarget}
        onClose={() => setSellTarget(null)}
        ticker={sellTarget?.ticker || ""}
        onConfirm={handleSellConfirmed}
      />

      <TxLifecycleDialog
        open={tx.open}
        onClose={tx.reset}
        title={`Sell transaction`}
        stage={tx.stage}
        mode={tx.mode}
        txSignature={tx.txSignature}
        errorMessage={tx.errorMessage}
      />
    </div>
  );
}
