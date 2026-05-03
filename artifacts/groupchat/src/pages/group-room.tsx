import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "wouter";
import {
  useGetGroup, getGetGroupQueryKey,
  useListGroupMembers, getListGroupMembersQueryKey,
  useListGroupMessages, getListGroupMessagesQueryKey,
  useGetGroupActivity, getGetGroupActivityQueryKey,
  usePostMessage, useReactToMessage, useRebalanceGroup,
  useEditMessage, useDeleteMessage,
  useGetMe,
  useBuildBuy, useConfirmBuy,
  useBuildTip, useConfirmTip,
  useReconcileMembership,
  usePatchGroup,
  useSearchGroupMessages,
  getSearchGroupMessagesQueryKey,
} from "@workspace/api-client-react";
import type { Message } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { formatUsd, formatCompactUsd, formatBps } from "@/lib/format";
import { Send, Coins, TrendingUp, ArrowRight, AlertCircle, Activity, Users, Plus, ShieldCheck, Info, Lock, Eye, Image as ImageIcon, X, Reply, Loader2, Search, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploader } from "@/components/image-uploader";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { TxLifecycleDialog, useTxLifecycle } from "@/components/tx-lifecycle-dialog";
import { BuySheet } from "@/components/buy-sell-sheet";
import { detectWallet, signAndSendBase64Tx } from "@/lib/solana-wallet";
import { MessageItem } from "@/components/message-item";
import { AvatarDisplay } from "@/components/avatar-display";
import { uploadFile, objectPathToUrl } from "@/lib/upload";

export default function GroupRoom() {
  const { id } = useParams();
  const groupId = parseInt(id || "0", 10);
  const { data: me } = useGetMe();
  const queryClient = useQueryClient();

  const { data: group, isLoading: groupLoading } = useGetGroup(groupId);
  const { data: members } = useListGroupMembers(groupId);
  const { data: messages } = useListGroupMessages(groupId, { limit: 50 });
  const { data: activity } = useGetGroupActivity(groupId);

  const postMessage = usePostMessage();
  const reactToMessage = useReactToMessage();
  const rebalanceGroup = useRebalanceGroup();
  const editMessage = useEditMessage();
  const deleteMessage = useDeleteMessage();
  const buildBuy = useBuildBuy();
  const confirmBuy = useConfirmBuy();
  const buildTip = useBuildTip();
  const confirmTip = useConfirmTip();
  const reconcile = useReconcileMembership();
  const patchGroup = usePatchGroup();

  const [messageContent, setMessageContent] = useState("");
  const [mentionState, setMentionState] = useState<{ open: boolean; query: string; start: number; index: number }>({
    open: false,
    query: "",
    start: 0,
    index: 0,
  });
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const [holdersOpen, setHoldersOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [editImageUrl, setEditImageUrl] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");

  const searchResults = useSearchGroupMessages(
    groupId,
    { q: searchQuery, limit: 30 },
    {
      query: {
        queryKey: getSearchGroupMessagesQueryKey(groupId, { q: searchQuery, limit: 30 }),
        enabled: searchOpen && searchQuery.length >= 2,
      },
    },
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const isMember = !!group?.isMember;
  const previewLocked = !!group?.previewLocked;

  const tx = useTxLifecycle();

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: getListGroupMessagesQueryKey(groupId) });
    queryClient.invalidateQueries({ queryKey: getGetGroupActivityQueryKey(groupId) });
    queryClient.invalidateQueries({ queryKey: getListGroupMembersQueryKey(groupId) });
    queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(groupId) });
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!messages || messages.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const msgId = params.get("msg");
    if (!msgId) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(`msg-${msgId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ring-2", "ring-primary/60", "rounded-md");
        window.setTimeout(() => {
          el.classList.remove("ring-2", "ring-primary/60", "rounded-md");
        }, 2400);
      }
    }, 200);
    return () => window.clearTimeout(t);
  }, [messages]);

  useEffect(() => {
    if (group && editGroupOpen) {
      setEditImageUrl(group.imageUrl ?? null);
      setEditDescription(group.description || "");
    }
  }, [editGroupOpen, group?.id]);

  useEffect(() => {
    const id = window.setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    if (!groupId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "subscribe", groupId }));
    ws.onmessage = () => invalidateAll();
    return () => ws.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  const handlePostMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageContent.trim() && !pendingImage) || !me?.user) return;
    const content = messageContent.trim() || (pendingImage ? "[image]" : "");
    const imageUrl = pendingImage;
    const parentId = replyTo?.id;
    setMessageContent("");
    setPendingImage(null);
    setReplyTo(null);
    try {
      await postMessage.mutateAsync({
        id: groupId,
        data: { content, imageUrl: imageUrl ?? null, parentId: parentId ?? null },
      });
    } catch {
      toast.error("Failed to send message");
      setMessageContent(content);
      setPendingImage(imageUrl);
    }
  };

  const handleEditMessage = async (messageId: number, content: string) => {
    try {
      const updated = await editMessage.mutateAsync({ messageId, data: { content } });
      // Patch the cached message in place so the editor sees the change
      // immediately without waiting for the WS broadcast roundtrip.
      queryClient.setQueriesData<{ messages?: Message[] } | undefined>(
        { queryKey: getListGroupMessagesQueryKey(groupId) },
        (old) => {
          if (!old?.messages) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === messageId ? { ...m, ...updated } : m)),
          };
        },
      );
    } catch {
      toast.error("Failed to edit");
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    if (!confirm("Delete this message?")) return;
    try {
      await deleteMessage.mutateAsync({ messageId });
      // Mark deleted in cache so the tombstone renders immediately for the
      // actor; other clients receive the "message-deleted" WS event which
      // triggers invalidateAll() in the WS handler.
      const nowIso = new Date().toISOString();
      queryClient.setQueriesData<{ messages?: Message[] } | undefined>(
        { queryKey: getListGroupMessagesQueryKey(groupId) },
        (old) => {
          if (!old?.messages) return old;
          return {
            ...old,
            messages: old.messages.map((m) =>
              m.id === messageId
                ? { ...m, deletedAt: nowIso, content: null, imageUrl: null, linkPreview: null }
                : m,
            ),
          };
        },
      );
    } catch {
      toast.error("Failed to delete");
    }
  };

  const handlePickImage = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Pick an image file");
      return;
    }
    setImageBusy(true);
    try {
      const url = await uploadFile(file);
      setPendingImage(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setImageBusy(false);
    }
  };

  const startReply = (m: Message) => {
    setReplyTo(m);
    inputRef.current?.focus();
  };

  const jumpToParent = (id: number) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const runSwapFlow = async (
    buildFn: () => Promise<{ mode: string; txBase64?: string | null; demoSignature?: string | null; reason?: string | null }>,
    confirmFn: (signature: string) => Promise<{ mode: string; txSignature: string }>,
    label: string,
    details: React.ReactNode,
  ) => {
    tx.start();
    tx.setStage("building");
    let built;
    try {
      built = await buildFn();
    } catch (err) {
      tx.fail(err instanceof Error ? err.message : "Failed to build transaction");
      return null;
    }
    tx.setMode(built.mode === "live" ? "live" : "demo");

    let signature: string;
    if (built.mode === "demo") {
      signature = built.demoSignature || `demo-${Date.now()}`;
      if (built.reason) toast.message(`${label} (demo)`, { description: built.reason });
    } else {
      if (!built.txBase64) { tx.fail("Server did not return a transaction"); return null; }
      const wallet = detectWallet();
      if (!wallet) { tx.fail("No Solana wallet detected. Install Phantom or Solflare."); return null; }
      tx.setStage("awaiting-signature");
      try {
        signature = await signAndSendBase64Tx(wallet.provider, built.txBase64);
      } catch (err) {
        tx.fail(err instanceof Error ? err.message : "Wallet rejected the transaction");
        return null;
      }
      tx.setStage("broadcasting");
      tx.setTxSignature(signature);
    }

    tx.setStage("confirming");
    try {
      const confirmed = await confirmFn(signature);
      tx.setTxSignature(confirmed.txSignature);
      tx.setStage("success");
      invalidateAll();
      return confirmed;
    } catch (err) {
      tx.fail(err instanceof Error ? err.message : "Confirmation failed");
      return null;
    }
  };

  const handleBuyConfirmed = async (solAmount: number, slippageBps: number) => {
    setBuyOpen(false);
    await runSwapFlow(
      async () => buildBuy.mutateAsync({ id: groupId, data: { solAmount, slippageBps } }),
      async (sig) => confirmBuy.mutateAsync({ id: groupId, data: { txSignature: sig } }),
      `Buy $${group?.ticker}`,
      <>
        <div>Action: <span className="text-foreground">Buy ${group?.ticker}</span></div>
        <div>SOL in: <span className="text-foreground">{solAmount}</span></div>
        <div>Slippage: <span className="text-foreground">{slippageBps} bps</span></div>
      </>,
    );
  };

  const handleTip = async (messageId: number) => {
    if (!me?.user) { toast.error("Connect to tip"); return; }
    if (!isMember) { toast.error(`Hold $${group?.ticker} to tip`); return; }
    const amountTokens = 100;
    await runSwapFlow(
      async () => buildTip.mutateAsync({ id: groupId, messageId, data: { amountTokens } }),
      async (sig) => {
        const r = await confirmTip.mutateAsync({ id: groupId, messageId, data: { txSignature: sig, amountTokens } });
        return { mode: r.mode, txSignature: r.tip.txSignature || sig };
      },
      `Tip ${amountTokens} $${group?.ticker}`,
      <>
        <div>Action: <span className="text-foreground">Tip {amountTokens} ${group?.ticker}</span></div>
        <div>Recipient: <span className="text-foreground">message #{messageId}</span></div>
      </>,
    );
  };

  const handleReact = async (messageId: number, emoji: string) => {
    if (!me?.user) { toast.error("Connect to react"); return; }
    try {
      await reactToMessage.mutateAsync({ id: groupId, messageId, data: { emoji } });
    } catch { /* ignore */ }
  };

  const handleRebalance = async () => {
    if (!me?.user) { toast.error("Connect to trigger rebalance"); return; }
    try {
      const result = await rebalanceGroup.mutateAsync({ id: groupId });
      toast.success(
        <div className="flex flex-col">
          <span className="font-bold">Rebalance Complete</span>
          <span className="font-mono text-[10px] text-muted-foreground truncate max-w-[220px]">{result.txSignature}</span>
        </div>
      );
    } catch {
      toast.error("Rebalance failed (cooldown?)");
    }
  };

  const handleReconcile = async () => {
    try {
      const r = await reconcile.mutateAsync({ id: groupId });
      toast.success(
        <div className="flex flex-col">
          <span className="font-bold">{r.isHolder ? "Holder confirmed" : "Not a holder"}</span>
          <span className="text-[10px] font-mono text-muted-foreground">
            {r.mode === "live" ? `On-chain balance: ${r.onChainBalance ?? 0}` : `Mode: ${r.mode}`}
          </span>
        </div>
      );
      invalidateAll();
    } catch {
      toast.error("Reconcile failed");
    }
  };

  if (groupLoading) {
    return <div className="flex-1 flex items-center justify-center"><div className="animate-pulse-green font-mono text-xl">LOADING TERMINAL...</div></div>;
  }
  if (!group) {
    return <div className="flex-1 flex items-center justify-center font-mono text-destructive">MARKET NOT FOUND</div>;
  }

  return (
    <div className="flex-1 flex flex-col h-[calc(100dvh-3.5rem)] overflow-hidden">
      {/* GROUP HEADER */}
      <div className="border-b border-border/50 bg-card/40 backdrop-blur px-4 md:px-6 py-3 flex items-center gap-4 shrink-0">
        <Link href="/groups" className="text-xs font-mono text-muted-foreground hover:text-primary transition-colors">
          MARKETS
        </Link>
        <span className="text-muted-foreground">/</span>
        <div className="w-9 h-9 rounded-md bg-secondary flex items-center justify-center font-mono font-bold text-sm border border-primary/20 overflow-hidden shrink-0">
          {group.imageUrl ? (
            <img
              src={objectPathToUrl(group.imageUrl) || group.imageUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            group.ticker.slice(0, 2)
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold font-mono tracking-tight">${group.ticker}</h1>
            <Badge variant="outline" className="text-[9px] font-mono border-primary/30 text-primary px-1.5 py-0">LIVE</Badge>
            {isMember && (
              <Badge className="text-[9px] font-mono bg-primary/15 text-primary border-primary/30 px-1.5 py-0">
                <ShieldCheck className="h-2.5 w-2.5 mr-0.5" /> HOLDER
              </Badge>
            )}
            {previewLocked && (
              <Badge className="text-[9px] font-mono bg-yellow-500/10 text-yellow-400 border-yellow-500/30 px-1.5 py-0">
                <Lock className="h-2.5 w-2.5 mr-0.5" /> PREVIEW
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground font-mono truncate">{group.name}</p>
        </div>
        <div className="hidden md:flex items-center gap-5 text-xs font-mono">
          <Stat label="PRICE" value={formatUsd(group.priceUsd)} accent />
          <Stat label="MCAP" value={formatCompactUsd(group.marketCapUsd)} />
          <Stat label="24H VOL" value={formatCompactUsd(group.volume24hUsd)} />
          <Stat label="LIFE FEES" value={formatCompactUsd(group.lifetimeFeesUsd)} accentClass="text-accent" />
        </div>
        <div className="flex md:hidden items-center gap-1">
          <Sheet open={holdersOpen} onOpenChange={setHoldersOpen}>
            <SheetTrigger asChild>
              <Button size="sm" variant="outline" className="font-mono text-[10px] px-2">
                <Users className="h-3 w-3 mr-1" /> {members?.length || 0}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-72 bg-card border-border/50">
              <div className="p-4 border-b border-border/50">
                <h3 className="font-mono text-xs font-bold text-glow flex items-center gap-2">
                  <Users className="h-3 w-3" /> HOLDERS · {members?.length || 0}
                </h3>
              </div>
              <div className="overflow-y-auto p-3 space-y-2">
                {members?.sort((a, b) => b.basisPoints - a.basisPoints).map((m) => (
                  <Link key={m.id} href={`/u/${m.user.xHandle}`}>
                    <div className="flex items-center gap-2 p-2 rounded hover:bg-secondary/40 cursor-pointer">
                      <AvatarDisplay user={m.user} size={28} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-mono truncate">@{m.user.xHandle}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {formatBps(m.basisPoints)} · {formatCompactUsd(m.lifetimeFeesUsd)}
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </SheetContent>
          </Sheet>
          <Sheet open={activityOpen} onOpenChange={setActivityOpen}>
            <SheetTrigger asChild>
              <Button size="sm" variant="outline" className="font-mono text-[10px] px-2">
                <Activity className="h-3 w-3 mr-1" /> ACT
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="p-0 w-80 bg-card border-border/50 overflow-y-auto">
              <div className="p-4 border-b border-border/50">
                <h3 className="font-mono text-xs font-bold text-glow flex items-center gap-2">
                  <Activity className="h-3 w-3 text-accent" /> WEEKLY SCORE
                </h3>
              </div>
              <div className="p-3 space-y-2">
                {activity?.rows.slice(0, 12).map((row) => (
                  <div key={row.user.id} className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold truncate pr-2">@{row.user.xHandle}</span>
                      <span className="text-muted-foreground">{row.score} PTS</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                      <span>{formatBps(row.currentBasisPoints)}</span>
                      <ArrowRight className="h-3 w-3" />
                      <span className={row.delta > 0 ? "text-primary" : row.delta < 0 ? "text-destructive" : ""}>
                        {formatBps(row.projectedBasisPoints)}
                      </span>
                      {row.delta !== 0 && (
                        <span className={row.delta > 0 ? "text-primary" : "text-destructive"}>
                          {row.delta > 0 ? "+" : ""}{row.delta}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </SheetContent>
          </Sheet>
        </div>
        {isMember && (
          <Button
            onClick={() => { setSearchOpen(true); setSearchInput(""); setSearchQuery(""); }}
            size="sm"
            variant="outline"
            className="font-mono text-[10px] shrink-0"
            title="Search messages"
          >
            <Search className="h-3 w-3 md:mr-1" />
            <span className="hidden md:inline">SEARCH</span>
          </Button>
        )}
        {me?.user && (group.createdById === me.user.id || members?.some((mm) => mm.user.id === me.user!.id && mm.role === "admin")) && (
          <Button
            onClick={() => setEditGroupOpen(true)}
            size="sm"
            variant="outline"
            className="font-mono text-[10px] shrink-0"
            title="Edit group image and description"
          >
            <Pencil className="h-3 w-3 md:mr-1" />
            <span className="hidden md:inline">EDIT</span>
          </Button>
        )}
        {!isMember && me?.user && (
          <Button
            onClick={() => setBuyOpen(true)}
            size="sm"
            className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow shrink-0"
          >
            <Plus className="h-3 w-3 mr-1" />
            BUY ${group.ticker}
          </Button>
        )}
        {isMember && me?.user?.walletAddress && (
          <Button
            onClick={handleReconcile}
            size="sm"
            variant="outline"
            disabled={reconcile.isPending}
            className="font-mono text-[10px] shrink-0"
            title="Re-check on-chain balance"
          >
            {reconcile.isPending ? "..." : "SYNC"}
          </Button>
        )}
      </div>

      {isMember && me?.user && !me.user.walletAddress && group.tokenMint && (
        <div className="border-b border-primary/30 bg-primary/10">
          <div className="px-3 md:px-4 py-1.5 flex items-center gap-2 text-[11px] font-mono">
            <span className="text-primary truncate">
              You&apos;re holding ${group.ticker} off-chain. Link your Solana wallet to verify holdings on-chain and receive royalties.
            </span>
            <Link href="/me/profile">
              <button
                type="button"
                className="ml-auto px-2 py-0.5 rounded border border-primary/40 text-primary hover:bg-primary/20 transition-colors shrink-0"
              >
                Link wallet
              </button>
            </Link>
          </div>
        </div>
      )}

      {/* MAIN GRID */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* LEFT: HOLDERS — desktop only; mobile uses Sheet */}
        <aside className="hidden md:flex w-60 lg:w-72 border-r border-border/50 bg-card/20 flex-col min-h-0">
          <div className="p-4 border-b border-border/50 shrink-0">
            <h3 className="font-mono text-[10px] font-bold text-muted-foreground flex items-center gap-2">
              <Users className="h-3 w-3" /> HOLDERS · {members?.length || 0}
            </h3>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {members?.sort((a,b) => b.basisPoints - a.basisPoints).map(member => (
              <Link key={member.id} href={`/u/${member.user.xHandle}`}>
                <div className="flex items-center gap-2 p-2 rounded hover:bg-card/50 transition-colors cursor-pointer">
                  <AvatarDisplay user={member.user} size={28} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-mono truncate">@{member.user.xHandle}</div>
                    <div className="text-[10px] text-muted-foreground flex gap-2 font-mono">
                      <span className="text-primary">{formatBps(member.basisPoints)}</span>
                      <span className="truncate">{formatCompactUsd(member.lifetimeFeesUsd)}</span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <div className="p-3 border-t border-border/50 bg-background/40 shrink-0">
            <div className="text-[9px] font-mono text-muted-foreground mb-1">DESCRIPTION</div>
            <p className="text-xs text-foreground/80 leading-snug line-clamp-3">{group.description}</p>
          </div>
        </aside>

        {/* CENTER: CHAT */}
        <section className="flex-1 flex flex-col min-w-0 bg-background relative min-h-0">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,hsla(var(--primary)/0.04)_0%,transparent_60%)] pointer-events-none" />

          {previewLocked ? (
            <PreviewPane
              ticker={group.ticker}
              messageCount={group.messageCount}
              messages={messages || []}
              recentTipUsd={messages?.reduce((s, m) => s + m.tipTotalUsd, 0) || 0}
              onBuy={() => setBuyOpen(true)}
              connected={!!me?.user}
            />
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-5 z-10">
                {!messages ? (
                  <div className="space-y-4">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="flex gap-3 animate-pulse">
                        <div className="w-9 h-9 rounded-full bg-card/60" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 w-24 bg-card/60 rounded" />
                          <div className="h-3 w-3/4 bg-card/60 rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <div className="font-mono text-sm text-muted-foreground mb-2">No transmissions yet.</div>
                    <div className="font-mono text-xs text-primary/70">
                      Be the first to broadcast to ${group.ticker} holders.
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <MessageItem
                      key={msg.id}
                      msg={msg}
                      isMember={isMember}
                      ticker={group.ticker}
                      isMine={!!me?.user && msg.user.id === me.user.id}
                      onTip={handleTip}
                      onReact={handleReact}
                      onReply={startReply}
                      onEdit={handleEditMessage}
                      onDelete={handleDeleteMessage}
                      onJumpToParent={jumpToParent}
                    />
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="p-3 md:p-4 border-t border-border/50 bg-background/80 backdrop-blur z-10 shrink-0">
                {!me?.user ? (
                  <Link href="/login">
                    <div className="bg-card/50 border border-primary/30 rounded-md p-3 text-center text-sm font-mono text-primary flex items-center justify-center gap-2 hover:bg-primary/10 transition-colors cursor-pointer">
                      <AlertCircle className="h-4 w-4" /> CONNECT X TO TRANSMIT
                    </div>
                  </Link>
                ) : (
                  <div className="space-y-2">
                    {replyTo && (
                      <div className="flex items-center gap-2 text-xs bg-primary/10 border border-primary/30 rounded px-2 py-1">
                        <Reply className="h-3 w-3 text-primary shrink-0" />
                        <span className="font-mono text-primary shrink-0">@{replyTo.user.xHandle}</span>
                        <span className="text-muted-foreground truncate flex-1">
                          {replyTo.content || "[image]"}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0 shrink-0"
                          onClick={() => setReplyTo(null)}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                    {pendingImage && (
                      <div className="flex items-center gap-2 text-xs bg-card/60 border border-border/40 rounded px-2 py-1">
                        <img
                          src={objectPathToUrl(pendingImage) || pendingImage}
                          alt=""
                          className="h-10 w-10 object-cover rounded"
                        />
                        <span className="text-muted-foreground flex-1 font-mono">Image attached</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0"
                          onClick={() => setPendingImage(null)}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                    <form
                      onSubmit={handlePostMessage}
                      className="flex gap-2"
                      onPaste={(e) => {
                        if (!isMember || imageBusy) return;
                        const items = e.clipboardData?.items;
                        if (!items) return;
                        for (let i = 0; i < items.length; i++) {
                          const it = items[i];
                          if (it && it.kind === "file" && it.type.startsWith("image/")) {
                            const f = it.getAsFile();
                            if (f) {
                              e.preventDefault();
                              void handlePickImage(f);
                              return;
                            }
                          }
                        }
                      }}
                      onDragOver={(e) => {
                        if (!isMember) return;
                        if (Array.from(e.dataTransfer.types).includes("Files")) {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        if (!isMember || imageBusy) return;
                        const f = e.dataTransfer.files?.[0];
                        if (f && f.type.startsWith("image/")) {
                          e.preventDefault();
                          void handlePickImage(f);
                        }
                      }}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void handlePickImage(f);
                        }}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="shrink-0 text-muted-foreground hover:text-primary"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={!isMember || imageBusy}
                        title={!isMember ? `Hold $${group.ticker} to attach` : "Attach image"}
                      >
                        {imageBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
                      </Button>
                      <div className="relative flex-1">
                        <Input
                          ref={inputRef}
                          value={messageContent}
                          onChange={e => {
                            const v = e.target.value;
                            setMessageContent(v);
                            const caret = e.target.selectionStart ?? v.length;
                            const upto = v.slice(0, caret);
                            const m = upto.match(/(?:^|\s)@([a-zA-Z0-9_]{0,32})$/);
                            if (m && m[1] !== undefined) {
                              const start = caret - (m[1].length + 1);
                              setMentionState({ open: true, query: m[1].toLowerCase(), start, index: 0 });
                            } else {
                              setMentionState((s) => (s.open ? { ...s, open: false } : s));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (!mentionState.open) return;
                            const matches = (members ?? [])
                              .filter((mm) => mm.user.xHandle.toLowerCase().startsWith(mentionState.query))
                              .slice(0, 6);
                            if (matches.length === 0) return;
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setMentionState((s) => ({ ...s, index: (s.index + 1) % matches.length }));
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setMentionState((s) => ({ ...s, index: (s.index - 1 + matches.length) % matches.length }));
                            } else if (e.key === "Enter" || e.key === "Tab") {
                              const pick = matches[mentionState.index] ?? matches[0];
                              if (pick) {
                                e.preventDefault();
                                const before = messageContent.slice(0, mentionState.start);
                                const afterStart = mentionState.start + 1 + mentionState.query.length;
                                const after = messageContent.slice(afterStart);
                                const insert = `@${pick.user.xHandle} `;
                                const next = before + insert + after;
                                setMessageContent(next);
                                setMentionState({ open: false, query: "", start: 0, index: 0 });
                                requestAnimationFrame(() => {
                                  const el = inputRef.current;
                                  if (el) {
                                    const pos = before.length + insert.length;
                                    el.focus();
                                    el.setSelectionRange(pos, pos);
                                  }
                                });
                              }
                            } else if (e.key === "Escape") {
                              setMentionState((s) => ({ ...s, open: false }));
                            }
                          }}
                          placeholder={
                            replyTo
                              ? `Reply to @${replyTo.user.xHandle}...`
                              : `Broadcast to $${group.ticker} holders... (use @handle to mention)`
                          }
                          className="w-full bg-card/50 border-primary/30 focus-visible:ring-primary/50 font-mono"
                          disabled={postMessage.isPending}
                          maxLength={2000}
                        />
                        {mentionState.open && (() => {
                          const matches = (members ?? [])
                            .filter((mm) => mm.user.xHandle.toLowerCase().startsWith(mentionState.query))
                            .slice(0, 6);
                          if (matches.length === 0) return null;
                          return (
                            <div
                              className="absolute bottom-full left-0 mb-1 w-72 max-w-[90vw] rounded-md border border-primary/30 bg-popover/95 shadow-lg backdrop-blur z-30"
                              data-testid="mention-popover"
                            >
                              {matches.map((mm, i) => (
                                <button
                                  key={mm.user.id}
                                  type="button"
                                  onMouseDown={(ev) => {
                                    ev.preventDefault();
                                    const before = messageContent.slice(0, mentionState.start);
                                    const afterStart = mentionState.start + 1 + mentionState.query.length;
                                    const after = messageContent.slice(afterStart);
                                    const insert = `@${mm.user.xHandle} `;
                                    setMessageContent(before + insert + after);
                                    setMentionState({ open: false, query: "", start: 0, index: 0 });
                                    requestAnimationFrame(() => {
                                      const el = inputRef.current;
                                      if (el) {
                                        const pos = before.length + insert.length;
                                        el.focus();
                                        el.setSelectionRange(pos, pos);
                                      }
                                    });
                                  }}
                                  className={`w-full text-left px-2 py-1.5 flex items-center gap-2 font-mono text-xs ${
                                    i === mentionState.index ? "bg-primary/20 text-primary" : "hover:bg-card/60"
                                  }`}
                                >
                                  <span className="text-primary">@{mm.user.xHandle}</span>
                                  {mm.user.displayName && (
                                    <span className="text-muted-foreground truncate">{mm.user.displayName}</span>
                                  )}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                      <Button
                        type="submit" size="icon"
                        className="bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 box-glow"
                        disabled={postMessage.isPending || (!messageContent.trim() && !pendingImage)}
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    </form>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* RIGHT: ACTIVITY / REBALANCE */}
        <aside className="hidden lg:flex w-80 border-l border-border/50 bg-card/20 flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <Card className="bg-background/50 border-border/50">
              <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-[10px] font-mono text-muted-foreground flex items-center gap-2">
                  <Activity className="h-3 w-3 text-accent" /> WEEKLY SCORE
                  <TooltipProvider delayDuration={100}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" className="text-muted-foreground hover:text-primary">
                          <Info className="h-3 w-3" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="max-w-xs font-mono text-[10px] leading-relaxed">
                        <div className="text-foreground mb-1">SCORING FORMULA</div>
                        <div className="text-muted-foreground">
                          score = √(min(messages, 10/hr)) × 5
                          <br />+ distinctReactors × 1.0
                          <br />+ tipsReceivedUsd × 2.0
                        </div>
                        <div className="text-foreground mt-2">REBALANCE</div>
                        <div className="text-muted-foreground">
                          newBps = 0.7 × (score / total) + 0.3 × carry
                          <br />Pushed to Bags every Sunday 00:00 UTC.
                        </div>
                        <div className="text-foreground mt-2">ANTI-SPAM</div>
                        <div className="text-muted-foreground">
                          Only first 10 msgs/hour count. Reactors de-dupe.
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </CardTitle>
                <Badge variant="outline" className="text-[9px] font-mono border-primary/30 text-primary px-1.5 py-0">LIVE</Badge>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-3">
                <p className="text-[10px] text-muted-foreground font-mono">
                  Royalties rebalance based on chat activity. Hover the info icon for the formula.
                </p>
                {activity?.rows.slice(0, 8).map(row => (
                  <div key={row.user.id} className="flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-mono font-bold truncate pr-2">{row.user.xHandle}</span>
                      <span className="text-[10px] font-mono text-muted-foreground text-right">{row.score} PTS</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                      <span className="w-12 text-right">{formatBps(row.currentBasisPoints)}</span>
                      <ArrowRight className="h-3 w-3 shrink-0" />
                      <span className={`w-12 ${row.delta > 0 ? 'text-primary' : row.delta < 0 ? 'text-destructive' : ''}`}>
                        {formatBps(row.projectedBasisPoints)}
                      </span>
                      {row.delta !== 0 && (
                        <span className={`text-[9px] ${row.delta > 0 ? 'text-primary' : 'text-destructive'}`}>
                          {row.delta > 0 ? '+' : ''}{row.delta} bps
                        </span>
                      )}
                    </div>
                    <div className="h-1 bg-secondary rounded-full overflow-hidden">
                      <div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, (row.projectedBasisPoints / 10000) * 100)}%` }} />
                    </div>
                  </div>
                ))}
                <div className="pt-3 mt-2 border-t border-border/50">
                  <Button
                    onClick={handleRebalance}
                    disabled={rebalanceGroup.isPending || !me?.user}
                    className="w-full h-9 text-xs font-mono bg-accent/15 text-accent hover:bg-accent hover:text-accent-foreground border border-accent/40"
                  >
                    {rebalanceGroup.isPending ? "EXECUTING TX..." : "TRIGGER ON-CHAIN REBALANCE"}
                  </Button>
                  <p className="text-[9px] text-center text-muted-foreground mt-2 font-mono">
                    Syncs projected splits to Bags protocol.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-background/50 border-border/50">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-[10px] font-mono text-muted-foreground flex items-center gap-2">
                  <TrendingUp className="h-3 w-3 text-primary" /> PROTOCOL FEE
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-2xl font-bold text-glow text-primary">500</span>
                  <span className="font-mono text-xs text-muted-foreground">BPS · 5%</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1 font-mono">
                  GROUPCHAT earns 5% of all ${group.ticker} fees via Bags partner config.
                </p>
              </CardContent>
            </Card>
          </div>
        </aside>
      </div>

      <BuySheet
        open={buyOpen}
        onClose={() => setBuyOpen(false)}
        ticker={group.ticker}
        onConfirm={handleBuyConfirmed}
      />

      <TxLifecycleDialog
        open={tx.open}
        onClose={tx.reset}
        title={`$${group.ticker} transaction`}
        stage={tx.stage}
        mode={tx.mode}
        txSignature={tx.txSignature}
        errorMessage={tx.errorMessage}
      />

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-xl bg-card border-border/60">
          <DialogHeader>
            <DialogTitle className="font-mono text-sm tracking-wider flex items-center gap-2">
              <Search className="h-3 w-3" /> SEARCH ${group.ticker} MESSAGES
            </DialogTitle>
          </DialogHeader>
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Type at least 2 characters..."
            autoFocus
            maxLength={64}
            className="font-mono"
          />
          <div className="max-h-80 overflow-y-auto space-y-2 mt-2">
            {searchQuery.length < 2 ? (
              <div className="text-center text-xs font-mono text-muted-foreground py-8">
                Search messages by content.
              </div>
            ) : searchResults.isLoading ? (
              <div className="text-center text-xs font-mono text-muted-foreground py-8">
                Searching...
              </div>
            ) : !searchResults.data || searchResults.data.length === 0 ? (
              <div className="text-center text-xs font-mono text-muted-foreground py-8">
                No matches.
              </div>
            ) : (
              searchResults.data.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setTimeout(() => {
                      const el = document.getElementById(`msg-${m.id}`);
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                        el.classList.add("ring-2", "ring-primary/60", "rounded-md");
                        setTimeout(() => {
                          el.classList.remove("ring-2", "ring-primary/60", "rounded-md");
                        }, 2400);
                      } else {
                        toast.message("Older message — scroll loaded history to find it.");
                      }
                    }, 150);
                  }}
                  className="w-full text-left p-2 rounded border border-border/40 bg-background/50 hover:bg-secondary/40 transition-colors"
                >
                  <div className="flex items-baseline gap-2 mb-0.5">
                    <span className="font-mono text-xs font-bold text-glow-accent">@{m.user.xHandle}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {new Date(m.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <div className="text-xs text-foreground/90 line-clamp-2">{m.content || "[image]"}</div>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={editGroupOpen} onOpenChange={setEditGroupOpen}>
        <DialogContent className="max-w-md bg-card border-border/60">
          <DialogHeader>
            <DialogTitle className="font-mono text-sm tracking-wider flex items-center gap-2">
              <Pencil className="h-3 w-3" /> EDIT ${group.ticker}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <div className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2">GROUP IMAGE</div>
              <ImageUploader value={editImageUrl} onChange={setEditImageUrl} label="Upload group image" />
            </div>
            <div>
              <label className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2 block">DESCRIPTION</label>
              <Textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                maxLength={280}
                rows={3}
                className="font-mono text-xs"
                placeholder="Tell holders what this group is about..."
              />
              <div className="text-[10px] font-mono text-muted-foreground mt-1 text-right">
                {editDescription.length}/280
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditGroupOpen(false)} className="font-mono">
              Cancel
            </Button>
            <Button
              disabled={patchGroup.isPending || !editDescription.trim()}
              onClick={async () => {
                try {
                  await patchGroup.mutateAsync({
                    id: groupId,
                    data: {
                      imageUrl: editImageUrl,
                      description: editDescription.trim(),
                    },
                  });
                  queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(groupId) });
                  setEditGroupOpen(false);
                  toast.success("Group updated");
                } catch {
                  toast.error("Failed to update group");
                }
              }}
              className="font-mono bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {patchGroup.isPending ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PreviewPane({
  ticker, messageCount, messages, recentTipUsd, onBuy, connected,
}: {
  ticker: string;
  messageCount: number;
  messages: Array<{ id: number; user: { xHandle: string }; createdAt: string; tipTotalUsd: number; reactionCount: number }>;
  recentTipUsd: number;
  onBuy: () => void;
  connected: boolean;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 z-10 text-center max-w-2xl mx-auto">
      <Lock className="h-10 w-10 text-yellow-400 mb-3" />
      <h2 className="font-mono text-2xl font-bold text-glow mb-2">CHAT IS TOKEN-GATED</h2>
      <p className="font-mono text-sm text-muted-foreground mb-6 max-w-md">
        Only ${ticker} holders can read messages and tip. Buy in to unlock the room. You can sell anytime.
      </p>

      <div className="grid grid-cols-3 gap-3 w-full max-w-md mb-6">
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-3">
            <div className="text-[9px] font-mono text-muted-foreground">RECENT MSGS</div>
            <div className="font-mono text-xl font-bold">{messageCount}</div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-3">
            <div className="text-[9px] font-mono text-muted-foreground">TIPS PAID</div>
            <div className="font-mono text-xl font-bold text-yellow-400">{formatUsd(recentTipUsd)}</div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border-border/50">
          <CardContent className="p-3">
            <div className="text-[9px] font-mono text-muted-foreground">ACTIVE NOW</div>
            <div className="font-mono text-xl font-bold flex items-center gap-1 justify-center">
              <Eye className="h-4 w-4 text-primary" /> {new Set(messages.map(m => m.user.xHandle)).size}
            </div>
          </CardContent>
        </Card>
      </div>

      {messages.length > 0 && (
        <div className="w-full max-w-md border border-border/50 rounded bg-card/30 p-3 mb-6">
          <div className="text-[9px] font-mono text-muted-foreground tracking-wider mb-2">RECENT ACTIVITY (METADATA)</div>
          <div className="space-y-1.5">
            {messages.slice(-5).reverse().map(m => (
              <div key={m.id} className="flex items-center gap-2 font-mono text-[11px] text-left">
                <span className="text-primary truncate w-20">{m.user.xHandle}</span>
                <span className="flex-1 text-muted-foreground italic">[message hidden]</span>
                <span className="text-[9px] text-muted-foreground">{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {connected ? (
        <Button onClick={onBuy} size="lg" className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow">
          <Plus className="h-4 w-4 mr-2" /> BUY ${ticker} TO UNLOCK
        </Button>
      ) : (
        <Link href="/login">
          <Button size="lg" className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow">
            CONNECT X TO BUY IN
          </Button>
        </Link>
      )}
    </div>
  );
}

function Stat({ label, value, accent, accentClass }: { label: string; value: string; accent?: boolean; accentClass?: string }) {
  return (
    <div className="flex flex-col items-end">
      <span className="text-[9px] text-muted-foreground">{label}</span>
      <span className={`font-bold ${accent ? "text-primary text-glow" : ""} ${accentClass || ""}`}>{value}</span>
    </div>
  );
}
