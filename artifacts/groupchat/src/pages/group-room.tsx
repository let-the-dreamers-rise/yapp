import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "wouter";
import { 
  useGetGroup, getGetGroupQueryKey,
  useListGroupMembers, getListGroupMembersQueryKey,
  useListGroupMessages, getListGroupMessagesQueryKey,
  useGetGroupActivity, getGetGroupActivityQueryKey,
  usePostMessage, useTipMessage, useReactToMessage, useRebalanceGroup,
  useGetMe
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUsd, formatCompactUsd, formatNumber, formatBps } from "@/lib/format";
import { Send, Zap, Coins, TrendingUp, ArrowRight, MessageSquare, AlertCircle, Activity } from "lucide-react";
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

  const [messageContent, setMessageContent] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!groupId) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "subscribe", groupId }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "message" || data.type === "react") {
          queryClient.invalidateQueries({ queryKey: getListGroupMessagesQueryKey(groupId) });
          queryClient.invalidateQueries({ queryKey: getGetGroupActivityQueryKey(groupId) });
        } else if (data.type === "tip") {
          queryClient.invalidateQueries({ queryKey: getListGroupMessagesQueryKey(groupId) });
          queryClient.invalidateQueries({ queryKey: getGetGroupActivityQueryKey(groupId) });
          queryClient.invalidateQueries({ queryKey: getListGroupMembersQueryKey(groupId) });
        } else if (data.type === "rebalance") {
          queryClient.invalidateQueries({ queryKey: getGetGroupActivityQueryKey(groupId) });
          queryClient.invalidateQueries({ queryKey: getListGroupMembersQueryKey(groupId) });
          queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(groupId) });
        }
      } catch (e) {
        console.error("WS parse error", e);
      }
    };

    return () => {
      ws.close();
    };
  }, [groupId, queryClient]);

  const handlePostMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageContent.trim() || !me?.user) return;
    
    const content = messageContent;
    setMessageContent("");
    
    try {
      await postMessage.mutateAsync({ id: groupId, data: { content } });
    } catch (e) {
      toast.error("Failed to send message");
      setMessageContent(content);
    }
  };

  const handleTip = async (messageId: number) => {
    if (!me?.user) {
      toast.error("Connect to tip");
      return;
    }
    try {
      const result = await tipMessage.mutateAsync({ id: groupId, messageId, data: { amountTokens: 100 } });
      if (result.txSignature) {
        toast.success(
          <div className="flex flex-col">
            <span className="font-bold">Tip Sent</span>
            <span className="font-mono text-xs text-muted-foreground truncate max-w-[200px]">{result.txSignature}</span>
          </div>
        );
      }
    } catch (e) {
      toast.error("Failed to send tip");
    }
  };

  const handleRebalance = async () => {
    if (!me?.user) {
      toast.error("Connect to trigger rebalance");
      return;
    }
    try {
      const result = await rebalanceGroup.mutateAsync({ id: groupId });
      toast.success(
        <div className="flex flex-col">
          <span className="font-bold">Rebalance Complete</span>
          <span className="font-mono text-xs text-muted-foreground truncate max-w-[200px]">{result.txSignature}</span>
        </div>
      );
    } catch (e) {
      toast.error("Rebalance failed. Often due to cooldown.");
    }
  };

  if (groupLoading) {
    return <div className="flex-1 flex items-center justify-center"><div className="animate-pulse-green font-mono text-xl">LOADING TERMINAL...</div></div>;
  }

  if (!group) {
    return <div className="flex-1 flex items-center justify-center font-mono text-destructive">MARKET NOT FOUND</div>;
  }

  return (
    <div className="flex-1 flex flex-col md:flex-row h-[calc(100vh-3.5rem)] overflow-hidden">
      
      {/* LEFT COLUMN: Identity & Members */}
      <div className="w-full md:w-64 lg:w-80 border-r border-border/50 bg-card/30 flex flex-col overflow-y-auto">
        <div className="p-6 border-b border-border/50">
          <div className="w-20 h-20 rounded-xl bg-secondary mb-4 flex items-center justify-center font-mono font-bold text-3xl border border-primary/20 overflow-hidden box-glow">
            {group.imageUrl ? (
              <img src={group.imageUrl} alt={group.ticker} className="w-full h-full object-cover" />
            ) : (
              group.ticker.slice(0, 2)
            )}
          </div>
          <h1 className="text-2xl font-bold font-mono tracking-tight">${group.ticker}</h1>
          <p className="text-sm text-muted-foreground mb-4">{group.name}</p>
          <div className="text-sm bg-background/50 p-3 rounded border border-border/50 font-mono">
            {group.description}
          </div>
        </div>

        <div className="flex-1 p-4">
          <h3 className="font-mono text-xs font-bold text-muted-foreground mb-4 flex items-center gap-2">
            <Zap className="h-3 w-3" /> HOLDERS ({members?.length || 0})
          </h3>
          <div className="space-y-3">
            {members?.map(member => (
              <div key={member.id} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-secondary border border-border/50 flex items-center justify-center text-xs font-mono">
                  {member.user.xHandle.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-mono truncate">{member.user.xHandle}</div>
                  <div className="text-xs text-muted-foreground flex gap-2 font-mono">
                    <span className="text-primary">{formatBps(member.basisPoints)}</span>
                    <span>{formatCompactUsd(member.lifetimeFeesUsd)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CENTER COLUMN: Chat */}
      <div className="flex-1 flex flex-col min-w-0 bg-background relative">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsla(var(--primary)/0.03)_0%,transparent_70%)] pointer-events-none" />
        
        <div className="flex-1 overflow-y-auto p-4 space-y-6 z-10">
          {messages?.map(msg => (
            <div key={msg.id} className="flex gap-4 group/msg">
              <div className="w-10 h-10 rounded-full bg-secondary shrink-0 border border-border/50 flex items-center justify-center font-mono text-sm">
                {msg.user.xHandle.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="font-bold font-mono text-sm text-glow-accent">{msg.user.xHandle}</span>
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {new Date(msg.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <div className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </div>
                
                <div className="mt-2 flex items-center gap-2 opacity-0 group-hover/msg:opacity-100 transition-opacity">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="h-6 px-2 text-xs font-mono bg-card/50 hover:bg-primary/20 hover:text-primary border-primary/20"
                    onClick={() => handleTip(msg.id)}
                    disabled={tipMessage.isPending}
                  >
                    <Coins className="h-3 w-3 mr-1" /> TIP
                  </Button>
                  {msg.tipTotalUsd > 0 && (
                    <Badge variant="secondary" className="h-6 font-mono text-xs bg-yellow-500/10 text-yellow-500 border-yellow-500/20">
                      +{formatUsd(msg.tipTotalUsd)}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        <div className="p-4 border-t border-border/50 bg-background z-10">
          {me?.user ? (
            <form onSubmit={handlePostMessage} className="flex gap-2">
              <Input
                value={messageContent}
                onChange={e => setMessageContent(e.target.value)}
                placeholder="Broadcast to network..."
                className="flex-1 bg-card/50 border-primary/30 focus-visible:ring-primary/50 font-mono"
                disabled={postMessage.isPending}
              />
              <Button 
                type="submit" 
                size="icon" 
                className="bg-primary text-primary-foreground hover:bg-primary/90 shrink-0"
                disabled={postMessage.isPending || !messageContent.trim()}
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <div className="bg-card/50 border border-border/50 rounded-md p-3 text-center text-sm font-mono text-muted-foreground flex items-center justify-center gap-2">
              <AlertCircle className="h-4 w-4" /> CONNECT X TO TRANSMIT
            </div>
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: Terminal Stats */}
      <div className="w-full md:w-72 lg:w-80 border-l border-border/50 bg-card/30 flex flex-col overflow-y-auto">
        <div className="p-4 space-y-4">
          
          <Card className="bg-background/50 border-border/50">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-xs font-mono text-muted-foreground flex items-center gap-2">
                <TrendingUp className="h-3 w-3 text-primary" /> LIVE METRICS
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 grid grid-cols-2 gap-4">
              <div>
                <div className="text-[10px] text-muted-foreground font-mono">PRICE</div>
                <div className="font-mono text-lg font-bold text-primary text-glow">{formatUsd(group.priceUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground font-mono">MCAP</div>
                <div className="font-mono text-lg font-bold">{formatCompactUsd(group.marketCapUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground font-mono">24H VOL</div>
                <div className="font-mono text-sm">{formatCompactUsd(group.volume24hUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground font-mono">LIFE FEES</div>
                <div className="font-mono text-sm text-accent">{formatCompactUsd(group.lifetimeFeesUsd)}</div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-background/50 border-border/50">
            <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-mono text-muted-foreground flex items-center gap-2">
                <Activity className="h-3 w-3 text-accent" /> WEEKLY SCORE
              </CardTitle>
              <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">LIVE</Badge>
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-3">
              {activity?.rows.slice(0,5).map(row => (
                <div key={row.user.id} className="flex flex-col gap-1">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono font-bold truncate pr-2">{row.user.xHandle}</span>
                    <span className="text-xs font-mono text-muted-foreground text-right">{row.score} PTS</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                    <span className="w-10 text-right">{formatBps(row.currentBasisPoints)}</span>
                    <ArrowRight className="h-3 w-3" />
                    <span className={`w-10 ${row.delta > 0 ? 'text-primary' : row.delta < 0 ? 'text-destructive' : ''}`}>
                      {formatBps(row.projectedBasisPoints)}
                    </span>
                  </div>
                  <div className="h-1 bg-secondary rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-primary" 
                      style={{ width: `${(row.projectedBasisPoints / 10000) * 100}%` }} 
                    />
                  </div>
                </div>
              ))}

              <div className="pt-4 mt-2 border-t border-border/50">
                <Button 
                  onClick={handleRebalance} 
                  disabled={rebalanceGroup.isPending || !me?.user}
                  className="w-full h-8 text-xs font-mono bg-accent/20 text-accent hover:bg-accent hover:text-accent-foreground border border-accent/50"
                >
                  {rebalanceGroup.isPending ? "EXECUTING TX..." : "TRIGGER ON-CHAIN REBALANCE"}
                </Button>
                <p className="text-[9px] text-center text-muted-foreground mt-2 font-mono">
                  Syncs projected splits to Bags protocol.
                </p>
              </div>
            </CardContent>
          </Card>

        </div>
      </div>

    </div>
  );
}
