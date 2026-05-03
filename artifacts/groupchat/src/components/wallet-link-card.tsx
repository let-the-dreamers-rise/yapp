import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useWalletChallenge,
  useLinkWallet,
  useUnlinkWallet,
  getGetMeQueryKey,
  type User,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Wallet, Link2, Unlink, ExternalLink, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { detectWallet, signLinkMessage } from "@/lib/solana-wallet";

function shorten(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export function WalletLinkCard({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const challenge = useWalletChallenge();
  const link = useLinkWallet();
  const unlink = useUnlinkWallet();
  const [busy, setBusy] = useState(false);

  const onLink = async () => {
    const detected = detectWallet();
    if (!detected) {
      toast.error("No Solana wallet found. Install Phantom or Solflare.");
      return;
    }
    setBusy(true);
    try {
      const ch = await challenge.mutateAsync();
      const signed = await signLinkMessage(detected.provider, ch.message);
      const updated = await link.mutateAsync({
        data: {
          publicKey: signed.publicKey,
          signature: signed.signatureBase58,
          nonce: ch.nonce,
        },
      });
      queryClient.setQueryData(getGetMeQueryKey(), { user: updated });
      toast.success(`Wallet linked: ${shorten(updated.walletAddress ?? "")}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to link wallet";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const onUnlink = async () => {
    setBusy(true);
    try {
      const updated = await unlink.mutateAsync();
      queryClient.setQueryData(getGetMeQueryKey(), { user: updated });
      toast.success("Wallet unlinked");
    } catch (err) {
      toast.error("Failed to unlink wallet");
    } finally {
      setBusy(false);
    }
  };

  const linked = !!user.walletAddress;

  return (
    <Card className="bg-card/40 border-border/50">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Wallet className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="font-mono font-bold tracking-tight">
                SOLANA PAYOUT WALLET
              </div>
              <div className="text-xs text-muted-foreground max-w-md">
                The address that receives your share of the partner fee on
                every Bags swap. Sign a one-time message to prove ownership —
                no transaction is sent.
              </div>
            </div>
          </div>
          {linked ? (
            <div className="flex items-center gap-1 text-[10px] font-mono text-primary border border-primary/40 rounded px-2 py-1">
              <ShieldCheck className="h-3 w-3" /> LINKED
            </div>
          ) : (
            <div className="text-[10px] font-mono text-muted-foreground border border-border/60 rounded px-2 py-1">
              NOT LINKED
            </div>
          )}
        </div>

        {linked && user.walletAddress ? (
          <div className="rounded-md bg-background/60 border border-border/60 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-mono text-muted-foreground tracking-wider">
                ADDRESS
              </div>
              <div className="font-mono text-sm truncate">
                {user.walletAddress}
              </div>
              {user.walletLinkedAt && (
                <div className="text-[10px] font-mono text-muted-foreground mt-1">
                  Linked {new Date(user.walletLinkedAt).toLocaleString()}
                </div>
              )}
            </div>
            <a
              href={`https://solscan.io/account/${user.walletAddress}`}
              target="_blank"
              rel="noreferrer noopener"
              className="text-muted-foreground hover:text-primary"
              title="View on Solscan"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          {linked ? (
            <>
              <Button
                type="button"
                onClick={onLink}
                disabled={busy}
                variant="outline"
                size="sm"
                className="font-mono"
              >
                <Link2 className="mr-2 h-3 w-3" /> Re-link wallet
              </Button>
              <Button
                type="button"
                onClick={onUnlink}
                disabled={busy}
                variant="ghost"
                size="sm"
                className="font-mono text-muted-foreground hover:text-destructive"
              >
                <Unlink className="mr-2 h-3 w-3" /> Unlink
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={onLink}
              disabled={busy}
              size="sm"
              className="font-mono bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Link2 className="mr-2 h-3 w-3" />
              {busy ? "WAITING FOR WALLET..." : "LINK PHANTOM / SOLFLARE"}
            </Button>
          )}
        </div>

        {!detectWallet() && !linked && (
          <p className="text-[11px] font-mono text-muted-foreground">
            No Solana wallet detected.{" "}
            <a
              href="https://phantom.app/download"
              target="_blank"
              rel="noreferrer noopener"
              className="text-primary underline"
            >
              Install Phantom
            </a>
            {" "}to continue.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
