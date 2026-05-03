import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, AlertTriangle, ExternalLink } from "lucide-react";

export type TxStage = "idle" | "building" | "awaiting-signature" | "broadcasting" | "confirming" | "success" | "error";

export interface TxLifecycleDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  stage: TxStage;
  mode?: "live" | "demo";
  txSignature?: string | null;
  details?: React.ReactNode;
  errorMessage?: string | null;
  onRetry?: () => void;
}

const STAGE_LABEL: Record<TxStage, string> = {
  idle: "Preparing",
  building: "Building transaction",
  "awaiting-signature": "Awaiting wallet signature",
  broadcasting: "Broadcasting to Solana",
  confirming: "Confirming on-chain",
  success: "Confirmed",
  error: "Transaction failed",
};

export function TxLifecycleDialog(props: TxLifecycleDialogProps) {
  const { open, onClose, title, stage, mode, txSignature, details, errorMessage, onRetry } = props;
  const inFlight = stage !== "idle" && stage !== "success" && stage !== "error";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !inFlight) onClose(); }}>
      <DialogContent className="bg-card border-primary/40 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-mono text-base flex items-center gap-2">
            {title}
            {mode === "demo" && (
              <span className="text-[9px] font-mono bg-yellow-500/15 text-yellow-400 border border-yellow-500/40 rounded px-1.5 py-0.5">
                DEMO
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="font-mono text-[11px]">
            {STAGE_LABEL[stage]}
          </DialogDescription>
        </DialogHeader>

        {details && <div className="text-xs font-mono text-muted-foreground space-y-1 border border-border/50 rounded p-3 bg-background/40">{details}</div>}

        <div className="flex items-center gap-3 py-2">
          {inFlight && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
          {stage === "success" && <CheckCircle2 className="h-5 w-5 text-primary" />}
          {stage === "error" && <AlertTriangle className="h-5 w-5 text-destructive" />}
          <div className="flex-1 text-xs font-mono">
            {stage === "awaiting-signature" && "Approve in your wallet to continue."}
            {stage === "broadcasting" && "Sending the signed transaction to validators."}
            {stage === "confirming" && "Waiting for finality (~10-30s)."}
            {stage === "success" && (mode === "demo" ? "Demo run complete. Live mode is disabled on this server." : "Transaction confirmed on Solana mainnet.")}
            {stage === "error" && <span className="text-destructive">{errorMessage || "Something went wrong."}</span>}
          </div>
        </div>

        {txSignature && (
          <div className="border border-border/50 rounded p-2 bg-background/40 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-muted-foreground truncate">{txSignature}</span>
            {mode === "live" && (
              <a
                href={`https://solscan.io/tx/${txSignature}`}
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline flex items-center gap-1 font-mono text-[10px] shrink-0"
              >
                Solscan <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}

        <DialogFooter>
          {stage === "error" && onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry} className="font-mono">RETRY</Button>
          )}
          <Button
            size="sm"
            disabled={inFlight}
            onClick={onClose}
            className="font-mono"
            variant={stage === "success" ? "default" : "outline"}
          >
            {stage === "success" ? "DONE" : inFlight ? "WORKING..." : "CLOSE"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function useTxLifecycle() {
  const [stage, setStage] = useState<TxStage>("idle");
  const [mode, setMode] = useState<"live" | "demo" | undefined>();
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  function start() {
    setOpen(true);
    setStage("building");
    setMode(undefined);
    setTxSignature(null);
    setErrorMessage(null);
  }
  function reset() {
    setOpen(false);
    setStage("idle");
    setMode(undefined);
    setTxSignature(null);
    setErrorMessage(null);
  }
  function fail(msg: string) {
    setStage("error");
    setErrorMessage(msg);
  }

  useEffect(() => () => { /* cleanup */ }, []);

  return { open, stage, mode, txSignature, errorMessage, setStage, setMode, setTxSignature, start, reset, fail, setOpen };
}
