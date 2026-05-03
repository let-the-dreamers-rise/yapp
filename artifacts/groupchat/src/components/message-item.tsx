import { useState } from "react";
import { Link } from "wouter";
import type { Message } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Coins, Reply, Pencil, Trash2, X, Check, MoreHorizontal } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatUsd } from "@/lib/format";
import { AvatarDisplay } from "./avatar-display";
import { objectPathToUrl } from "@/lib/upload";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

export function MessageContent({ content }: { content: string }) {
  const parts = content.split(/(@[a-zA-Z0-9_]{1,32}|https?:\/\/\S+)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null;
        if (p.startsWith("@")) {
          const handle = p.slice(1).toLowerCase();
          return (
            <Link key={i} href={`/u/${handle}`}>
              <span
                className="inline-flex items-center rounded-md bg-primary/15 px-1.5 py-0.5 mx-px font-mono text-[12px] text-primary border border-primary/30 hover:bg-primary/25 cursor-pointer transition-colors"
                data-testid="mention-chip"
              >
                {p}
              </span>
            </Link>
          );
        }
        if (/^https?:\/\//i.test(p)) {
          return (
            <a
              key={i}
              href={p}
              target="_blank"
              rel="noreferrer noopener"
              className="text-accent underline break-all"
            >
              {p}
            </a>
          );
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

export function MessageItem({
  msg,
  isMember,
  ticker,
  isMine,
  onTip,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onJumpToParent,
}: {
  msg: Message;
  isMember: boolean;
  ticker: string;
  isMine: boolean;
  onTip: (id: number) => void;
  onReact: (id: number, emoji: string) => void;
  onReply: (msg: Message) => void;
  onEdit: (id: number, content: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onJumpToParent?: (id: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(msg.content || "");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const isDeleted = !!msg.deletedAt;
  const imgUrl = objectPathToUrl(msg.imageUrl ?? null);

  if (isDeleted) {
    return (
      <div id={`msg-${msg.id}`} className="flex gap-3 opacity-60">
        <AvatarDisplay user={msg.user} size={36} />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 mb-0.5">
            <span className="font-bold font-mono text-sm text-muted-foreground">
              @{msg.user.xHandle}
            </span>
            <span className="text-[10px] text-muted-foreground font-mono">
              {new Date(msg.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
          <div className="text-xs italic text-muted-foreground">[message deleted]</div>
        </div>
      </div>
    );
  }

  return (
    <div id={`msg-${msg.id}`} className="flex gap-3 group/msg">
      <Link href={`/u/${msg.user.xHandle}`}>
        <div className="cursor-pointer">
          <AvatarDisplay user={msg.user} size={36} />
        </div>
      </Link>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5 flex-wrap">
          <Link href={`/u/${msg.user.xHandle}`}>
            <span className="font-bold font-mono text-sm text-glow-accent cursor-pointer hover:underline">
              @{msg.user.xHandle}
            </span>
          </Link>
          <span className="text-[10px] text-muted-foreground font-mono">
            {new Date(msg.createdAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          {msg.editedAt && (
            <span className="text-[9px] text-muted-foreground font-mono italic">(edited)</span>
          )}
          {msg.tipTotalUsd > 0 && (
            <Badge className="h-5 font-mono text-[10px] bg-yellow-500/10 text-yellow-400 border-yellow-500/30 px-1.5">
              <Coins className="h-2.5 w-2.5 mr-0.5" /> +{formatUsd(msg.tipTotalUsd)}
            </Badge>
          )}
        </div>

        {msg.parent && (
          <button
            type="button"
            onClick={() => onJumpToParent?.(msg.parent!.id)}
            className="mb-1 flex items-start gap-1.5 text-left text-[11px] border-l-2 border-primary/40 pl-2 py-0.5 bg-card/30 rounded-r hover:bg-card/60 max-w-full"
          >
            <Reply className="h-3 w-3 text-primary mt-0.5 shrink-0" />
            <span className="text-primary font-mono shrink-0">@{msg.parent.user.xHandle}</span>
            <span className="text-muted-foreground truncate">
              {msg.parent.deletedAt ? "[deleted]" : msg.parent.content || "..."}
            </span>
          </button>
        )}

        {editing ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              await onEdit(msg.id, draft.trim());
              setEditing(false);
            }}
            className="flex gap-2 my-1"
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
              className="font-mono text-sm h-8"
              maxLength={2000}
            />
            <Button type="submit" size="sm" className="h-8 px-2">
              <Check className="h-3 w-3" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 px-2"
              onClick={() => {
                setEditing(false);
                setDraft(msg.content || "");
              }}
            >
              <X className="h-3 w-3" />
            </Button>
          </form>
        ) : (
          <>
            <div className="text-sm text-foreground/95 whitespace-pre-wrap leading-relaxed break-words">
              <MessageContent content={msg.content || ""} />
            </div>
            {imgUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="block mt-2 cursor-zoom-in"
                  aria-label="Open image"
                >
                  <img
                    src={imgUrl}
                    alt=""
                    className="max-h-72 max-w-sm rounded border border-border/40 object-cover hover:border-primary/40 transition-colors"
                  />
                </button>
                <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
                  <DialogContent className="max-w-[95vw] max-h-[95vh] p-2 bg-background/95 border-border/50 flex items-center justify-center">
                    <DialogTitle className="sr-only">Image</DialogTitle>
                    <img
                      src={imgUrl}
                      alt=""
                      className="max-h-[90vh] max-w-full object-contain rounded"
                    />
                  </DialogContent>
                </Dialog>
              </>
            )}
            {msg.linkPreview && (msg.linkPreview.title || msg.linkPreview.description || msg.linkPreview.imageUrl) && (
              <a
                href={msg.linkPreview.url}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-2 flex max-w-md gap-3 rounded border border-border/40 bg-card/40 p-2 hover:bg-card/70 transition-colors"
              >
                {msg.linkPreview.imageUrl && (
                  <img
                    src={msg.linkPreview.imageUrl}
                    alt=""
                    className="h-16 w-16 rounded object-cover shrink-0 bg-secondary"
                    loading="lazy"
                  />
                )}
                <div className="flex-1 min-w-0 flex flex-col justify-center">
                  {msg.linkPreview.siteName && (
                    <div className="text-[9px] font-mono text-muted-foreground uppercase tracking-wider truncate">
                      {msg.linkPreview.siteName}
                    </div>
                  )}
                  {msg.linkPreview.title && (
                    <div className="text-xs font-bold text-foreground/95 line-clamp-2">
                      {msg.linkPreview.title}
                    </div>
                  )}
                  {msg.linkPreview.description && (
                    <div className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                      {msg.linkPreview.description}
                    </div>
                  )}
                </div>
              </a>
            )}
          </>
        )}

        {msg.reactionCount > 0 && (
          <div className="mt-1.5 flex gap-1">
            <span className="text-[10px] font-mono bg-card/60 border border-border/40 rounded px-1.5 py-0.5 text-accent">
              {msg.reactionCount} reactions
            </span>
          </div>
        )}

        {!editing && (
          <div className="mt-1.5 flex items-center gap-1 opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[10px] font-mono hover:bg-primary/15 hover:text-primary"
              onClick={() => onReply(msg)}
              disabled={!isMember}
              title={!isMember ? `Hold $${ticker} to reply` : "Reply"}
            >
              <Reply className="h-3 w-3 mr-1" /> REPLY
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[10px] font-mono hover:bg-primary/15 hover:text-primary"
              onClick={() => onTip(msg.id)}
              disabled={!isMember}
              title={!isMember ? `Hold $${ticker} to tip` : `Tip 100 $${ticker}`}
            >
              <Coins className="h-3 w-3 mr-1" /> TIP
            </Button>
            {["fire", "rocket", "100"].map((e) => (
              <Button
                key={e}
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[10px] font-mono hover:bg-accent/15 hover:text-accent"
                onClick={() => onReact(msg.id, e)}
                disabled={!isMember}
              >
                {e}
              </Button>
            ))}
            {isMine && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-6 px-1.5 text-muted-foreground">
                    <MoreHorizontal className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="font-mono text-xs">
                  <DropdownMenuItem onClick={() => setEditing(true)}>
                    <Pencil className="h-3 w-3 mr-2" /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => void onDelete(msg.id)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="h-3 w-3 mr-2" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
