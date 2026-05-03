import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface BuySheetProps {
  open: boolean;
  onClose: () => void;
  ticker: string;
  onConfirm: (solAmount: number, slippageBps: number) => void;
}

export function BuySheet({ open, onClose, ticker, onConfirm }: BuySheetProps) {
  const [sol, setSol] = useState("0.05");
  const [slippage, setSlippage] = useState("100");
  const solNum = parseFloat(sol);
  const slipNum = parseInt(slippage, 10);
  const valid = Number.isFinite(solNum) && solNum >= 0.0001 && solNum <= 10 && Number.isFinite(slipNum) && slipNum >= 10 && slipNum <= 2000;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-card border-primary/40 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-mono">BUY ${ticker}</DialogTitle>
          <DialogDescription className="font-mono text-[11px]">
            Swap SOL for ${ticker} via Bags. You'll sign in your wallet.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-mono text-muted-foreground">SOL AMOUNT</label>
            <div className="flex gap-1 mt-1">
              {["0.01", "0.05", "0.1", "0.25", "0.5"].map(p => (
                <Button key={p} type="button" size="sm" variant={sol === p ? "default" : "outline"} className="font-mono text-[10px] flex-1 px-1" onClick={() => setSol(p)}>{p}</Button>
              ))}
            </div>
            <Input value={sol} onChange={e => setSol(e.target.value)} className="font-mono mt-2" inputMode="decimal" />
          </div>
          <div>
            <label className="text-[10px] font-mono text-muted-foreground">SLIPPAGE (bps)</label>
            <div className="flex gap-1 mt-1">
              {["50", "100", "300", "500"].map(p => (
                <Button key={p} type="button" size="sm" variant={slippage === p ? "default" : "outline"} className="font-mono text-[10px] flex-1" onClick={() => setSlippage(p)}>{p}</Button>
              ))}
            </div>
          </div>
          <Button
            disabled={!valid}
            onClick={() => onConfirm(solNum, slipNum)}
            className="w-full font-mono bg-primary text-primary-foreground hover:bg-primary/90"
          >
            REVIEW & SIGN
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface SellSheetProps {
  open: boolean;
  onClose: () => void;
  ticker: string;
  onConfirm: (tokenAmount: number, slippageBps: number) => void;
  maxTokens?: number;
}

export function SellSheet({ open, onClose, ticker, onConfirm, maxTokens }: SellSheetProps) {
  const [amt, setAmt] = useState(maxTokens ? String(maxTokens) : "");
  const [slippage, setSlippage] = useState("100");
  const amtNum = parseFloat(amt);
  const slipNum = parseInt(slippage, 10);
  const valid = Number.isFinite(amtNum) && amtNum > 0 && Number.isFinite(slipNum) && slipNum >= 10 && slipNum <= 2000;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-card border-destructive/40 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-mono">SELL ${ticker}</DialogTitle>
          <DialogDescription className="font-mono text-[11px]">
            Sell your ${ticker} back to SOL. You'll lose chat access if you sell your full balance.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-mono text-muted-foreground">
              TOKEN AMOUNT {maxTokens ? `· bal ${maxTokens.toLocaleString()}` : ""}
            </label>
            <Input value={amt} onChange={e => setAmt(e.target.value)} className="font-mono mt-1" inputMode="decimal" placeholder="0.0" />
            {maxTokens && (
              <div className="flex gap-1 mt-2">
                {[0.25, 0.5, 0.75, 1].map(f => (
                  <Button key={f} type="button" size="sm" variant="outline" className="font-mono text-[10px] flex-1" onClick={() => setAmt(String(maxTokens * f))}>
                    {f === 1 ? "MAX" : `${f * 100}%`}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="text-[10px] font-mono text-muted-foreground">SLIPPAGE (bps)</label>
            <div className="flex gap-1 mt-1">
              {["50", "100", "300", "500"].map(p => (
                <Button key={p} type="button" size="sm" variant={slippage === p ? "default" : "outline"} className="font-mono text-[10px] flex-1" onClick={() => setSlippage(p)}>{p}</Button>
              ))}
            </div>
          </div>
          <Button
            disabled={!valid}
            onClick={() => onConfirm(amtNum, slipNum)}
            variant="destructive"
            className="w-full font-mono"
          >
            REVIEW & SIGN
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
