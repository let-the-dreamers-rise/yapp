import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "wouter";
import {
  useGetGroup, getGetGroupQueryKey,
  useListGroupMembers, getListGroupMembersQueryKey,
  useListGroupMessages, getListGroupMessagesQueryKey,
  useGetGroupActivity, getGetGroupActivityQueryKey,
  usePostMessage, useTipMessage, useReactToMessage, useRebalanceGroup,
  useJoinGroup, useGetMe
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUsd, formatCompactUsd, formatBps } from "@/lib/format";
import { Send, Zap, Coins, TrendingUp, ArrowRight, AlertCircle, Activity, Users, Plus, ShieldCheck, Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";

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
  const tipMessage = useTipMessage();
  const reactToMessage = useReactToMessage();
  const rebalanceGroup = useRebalanceGroup();
  const joinGroup = useJoinGroup();

  const [messageContent, setMessageContent] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const isMember = !!me?.user && !!members?.some(m => m.user.id === me.user!.id);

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
    if (!messageContent.trim() || !me?.user) return;
    const content = messageContent;
    setMessageContent("");
    try {
      await postMessage.mutateAsync({ id: groupId, data: { content } });
    } catch {
      toast.error("Failed to send message");
      setMessageContent(content);
    }
  };

  const handleTip = async (messageId: number) => {
    if (!me?.user) { toast.error("Connect to tip"); return; }
    try {
      const result = await tipMessage.mutateAsync({ id: groupId, messageId, data: { amountTokens: 100 } });
      toast.success(
        <div className="flex flex-col">
          <span className="font-bold">Tip Sent · 100 ${group?.ticker}</span>
          <span className="font-mono text-[10px] text-muted-foreground truncate max-w-[220px]">{result.txSignature}</span>
        </div>
      );
    } catch {
      toast.error("Failed to send tip");
    }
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

  const handleJoin = async () => {
    if (!me?.user) { toast.error("Connect X to buy in"); return; }
    try {
      await joinGroup.mutateAsync({ id: groupId });
      toast.success(
        <div className="flex flex-col">
          <span className="font-bold">You hold ${group?.ticker}</span>
          <span className="text-xs text-muted-foreground">Chat unlocked. Earn fees by participating.</span>
        </div>
      );
      invalidateAll();
    } catch {
      toast.error("Failed to join");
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
        <div className="w-9 h-9 rounded-md bg-secondary flex items-center justify-center font-mono font-bold text-sm border border-primary/20">
          {group.ticker.slice(0, 2)}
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
          </div>
          <p className="text-[11px] text-muted-foreground font-mono truncate">{group.name}</p>
        </div>
        <div className="hidden md:flex items-center gap-5 text-xs font-mono">
          <Stat label="PRICE" value={formatUsd(group.priceUsd)} accent />
          <Stat label="MCAP" value={formatCompactUsd(group.marketCapUsd)} />
          <Stat label="24H VOL" value={formatCompactUsd(group.volume24hUsd)} />
          <Stat label="LIFE FEES" value={formatCompactUsd(group.lifetimeFeesUsd)} accentClass="text-accent" />
        </div>
        {!isMember && me?.user && (
          <Button
            onClick={handleJoin}
            disabled={joinGroup.isPending}
            size="sm"
            className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow shrink-0"
          >
            <Plus className="h-3 w-3 mr-1" />
            {joinGroup.isPending ? "BUYING..." : `BUY $${group.ticker}`}
          </Button>
        )}
      </div>

      {/* MAIN GRID */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* LEFT: HOLDERS */}
        <aside className="w-full md:w-60 lg:w-72 border-r border-border/50 bg-card/20 flex flex-col min-h-0">
          <div className="p-4 border-b border-border/50 shrink-0">
            <h3 className="font-mono text-[10px] font-bold text-muted-foreground flex items-center gap-2">
              <Users className="h-3 w-3" /> HOLDERS · {members?.length || 0}
            </h3>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {members?.sort((a,b) => b.basisPoints - a.basisPoints).map(member => (
              <div key={member.id} className="flex items-center gap-2 p-2 rounded hover:bg-card/50 transition-colors">
                <div className="w-7 h-7 rounded-full bg-secondary border border-border/50 flex items-center justify-center text-[10px] font-mono shrink-0">
                  {member.user.xHandle.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-mono truncate">{member.user.xHandle}</div>
                  <div className="text-[10px] text-muted-foreground flex gap-2 font-mono">
                    <span className="text-primary">{formatBps(member.basisPoints)}</span>
                    <span className="truncate">{formatCompactUsd(member.lifetimeFeesUsd)}</span>
                  </div>
                </div>
              </div>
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
          <div className="flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-5 z-10">
            {messages?.map(msg => (
              <div key={msg.id} className="flex gap-3 group/msg">
                <div className="w-9 h-9 rounded-full bg-secondary shrink-0 border border-border/50 flex items-center justify-center font-mono text-xs">
                  {msg.user.xHandle.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 mb-0.5">
                    <span className="font-bold font-mono text-sm text-glow-accent">{msg.user.xHandle}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {msg.tipTotalUsd > 0 && (
                      <Badge className="h-5 font-mono text-[10px] bg-yellow-500/10 text-yellow-400 border-yellow-500/30 px-1.5">
                        <Coins className="h-2.5 w-2.5 mr-0.5" /> +{formatUsd(msg.tipTotalUsd)}
                      </Badge>
                    )}
                  </div>
                  <div className="text-sm text-foreground/95 whitespace-pre-wrap leading-relaxed break-words">
                    {msg.content}
                  </div>
                  {msg.reactionCount > 0 && (
                    <div className="mt-1.5 flex gap-1">
                      <span className="text-[10px] font-mono bg-card/60 border border-border/40 rounded px-1.5 py-0.5 text-accent">
                        {msg.reactionCount} reactions
                      </span>
                    </div>
                  )}
                  <div className="mt-1.5 flex items-center gap-1 opacity-0 group-hover/msg:opacity-100 transition-opacity">
                    <Button
                      variant="ghost" size="sm"
                      className="h-6 px-2 text-[10px] font-mono hover:bg-primary/15 hover:text-primary"
                      onClick={() => handleTip(msg.id)}
                      disabled={tipMessage.isPending || !isMember}
                      title={!isMember ? "Hold $" + group.ticker + " to tip" : "Tip 100 $" + group.ticker}
                    >
                      <Coins className="h-3 w-3 mr-1" /> TIP
                    </Button>
                    {["fire", "rocket", "100"].map(e => (
                      <Button
                        key={e}
                        variant="ghost" size="sm"
                        className="h-6 px-2 text-[10px] font-mono hover:bg-accent/15 hover:text-accent"
                        onClick={() => handleReact(msg.id, e)}
                        disabled={!isMember}
                      >
                        {e}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="p-3 md:p-4 border-t border-border/50 bg-background/80 backdrop-blur z-10 shrink-0">
            {!me?.user ? (
              <Link href="/login">
                <div className="bg-card/50 border border-primary/30 rounded-md p-3 text-center text-sm font-mono text-primary flex items-center justify-center gap-2 hover:bg-primary/10 transition-colors cursor-pointer">
                  <AlertCircle className="h-4 w-4" /> CONNECT X TO TRANSMIT
                </div>
              </Link>
            ) : !isMember ? (
              <button
                onClick={handleJoin}
                disabled={joinGroup.isPending}
                className="w-full bg-primary/10 border border-primary/40 rounded-md p-3 text-center text-sm font-mono text-primary flex items-center justify-center gap-2 hover:bg-primary/20 transition-colors disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> {joinGroup.isPending ? "BUYING..." : `BUY $${group.ticker} TO UNLOCK CHAT`}
              </button>
            ) : (
              <form onSubmit={handlePostMessage} className="flex gap-2">
                <Input
                  value={messageContent}
                  onChange={e => setMessageContent(e.target.value)}
                  placeholder={`Broadcast to $${group.ticker} holders...`}
                  className="flex-1 bg-card/50 border-primary/30 focus-visible:ring-primary/50 font-mono"
                  disabled={postMessage.isPending}
                  maxLength={500}
                />
                <Button
                  type="submit" size="icon"
                  className="bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 box-glow"
                  disabled={postMessage.isPending || !messageContent.trim()}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            )}
          </div>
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
