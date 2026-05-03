import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import {
  useListNotifications,
  useMarkNotificationsRead,
  getListNotificationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Bell, AtSign, Reply, Coins, Shuffle } from "lucide-react";

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  mention: AtSign,
  reply: Reply,
  tip: Coins,
  rebalance: Shuffle,
  system: Bell,
};

export function NotificationBell() {
  const { data, refetch } = useListNotifications(undefined, {
    query: { queryKey: getListNotificationsQueryKey(), refetchInterval: 15000 },
  });
  const markRead = useMarkNotificationsRead();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
        if (m.type === "notification") refetch();
      } catch {}
    };
    return () => ws.close();
  }, [refetch]);

  const unread = data?.unread ?? 0;
  const rows = data?.rows ?? [];

  const handleOpen = (next: boolean) => {
    setOpen(next);
    if (next && unread > 0) {
      void markRead.mutateAsync({ data: {} }).then(() => {
        qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
      });
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative text-muted-foreground hover:text-primary"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-mono font-bold flex items-center justify-center">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 bg-card border-border/50">
        <div className="flex items-center justify-between p-3 border-b border-border/50">
          <span className="font-mono text-xs font-bold text-glow">NOTIFICATIONS</span>
          <span className="text-[10px] font-mono text-muted-foreground">{rows.length}</span>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground font-mono">
              You're all caught up.
            </div>
          ) : (
            rows.map((n) => {
              const Icon = KIND_ICON[n.kind] || Bell;
              const path = n.groupId
                ? `/groups/${n.groupId}${n.messageId ? `?msg=${n.messageId}` : ""}`
                : "/";
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setLocation(path);
                  }}
                  className={`w-full text-left p-3 border-b border-border/30 flex items-start gap-2 hover:bg-secondary/40 transition-colors ${
                    !n.readAt ? "bg-primary/5" : ""
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs leading-snug break-words">{n.summary}</div>
                    <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                      {new Date(n.createdAt).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {n.groupTicker ? ` · $${n.groupTicker}` : ""}
                    </div>
                  </div>
                  {!n.readAt && <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
