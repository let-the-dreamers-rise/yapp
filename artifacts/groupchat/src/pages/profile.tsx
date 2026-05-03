import { Link, useParams } from "wouter";
import { useGetProfile, useGetMe } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AvatarDisplay } from "@/components/avatar-display";
import { formatUsd, formatCompactUsd, formatBps } from "@/lib/format";
import { objectPathToUrl } from "@/lib/upload";
import { ArrowRight, Coins, MessageSquare, TrendingUp, Pencil, Wallet, Lock } from "lucide-react";

export default function Profile() {
  const { handle } = useParams<{ handle: string }>();
  const { data, isLoading, error } = useGetProfile(handle || "");
  const { data: me } = useGetMe();
  const isMe = !!me?.user && me.user.xHandle.toLowerCase() === (handle || "").toLowerCase();

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-4xl">
        <div className="h-32 animate-pulse bg-card/40 rounded-md" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container mx-auto px-4 py-24 text-center max-w-md">
        <div className="font-mono text-2xl text-glow-accent mb-3">@{handle}</div>
        <p className="text-sm text-muted-foreground font-mono">User not found.</p>
        <Link href="/groups">
          <Button variant="outline" size="sm" className="mt-6 font-mono">
            Browse markets <ArrowRight className="ml-1 h-3 w-3" />
          </Button>
        </Link>
      </div>
    );
  }

  const { user, totalLifetimeFeesUsd, groupCount, messageCount, totalTipsReceivedUsd, memberships, recentMessages } =
    data;
  const truncWallet = (w: string | null) =>
    w && w.length > 10 ? `${w.slice(0, 4)}...${w.slice(-4)}` : w;

  return (
    <div className="container mx-auto px-4 py-10 max-w-5xl">
      <Card className="bg-card/40 border-border/50 mb-6">
        <CardContent className="p-6 flex flex-col md:flex-row items-start md:items-center gap-5">
          <AvatarDisplay user={user} size={88} />
          <div className="flex-1 min-w-0">
            <div className="font-mono text-2xl font-bold text-glow">@{user.xHandle}</div>
            <div className="text-muted-foreground">{user.displayName}</div>
            <div className="text-[10px] font-mono text-muted-foreground mt-1">
              Member since{" "}
              {new Date(user.createdAt).toLocaleDateString([], {
                month: "short",
                year: "numeric",
              })}
            </div>
            {user.walletAddress && (
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(user.walletAddress!)}
                className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground hover:text-primary transition-colors"
                title="Click to copy wallet address"
                data-testid="profile-wallet"
              >
                <Wallet className="h-3 w-3" />
                {truncWallet(user.walletAddress)}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isMe && (
              <Link href="/me/profile">
                <Button variant="outline" size="sm" className="font-mono text-xs">
                  <Pencil className="h-3 w-3 mr-1" /> Edit profile
                </Button>
              </Link>
            )}
            <a
              href={`https://x.com/${user.xHandle}`}
              target="_blank"
              rel="noreferrer noopener"
              className="font-mono text-xs text-primary hover:underline"
            >
              View on X →
            </a>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        <Stat label="LIFETIME EARNED" value={formatUsd(totalLifetimeFeesUsd)} icon={TrendingUp} />
        <Stat label="GROUPS" value={String(groupCount)} icon={MessageSquare} />
        <Stat label="MESSAGES" value={String(messageCount)} icon={MessageSquare} />
        <Stat label="TIPS RECEIVED" value={formatUsd(totalTipsReceivedUsd)} icon={Coins} />
      </div>

      <h2 className="font-mono text-sm text-glow tracking-wider mb-3">RECENT ACTIVITY</h2>
      {recentMessages.length === 0 ? (
        <Card className="bg-card/30 border-dashed border-border/50 mb-8">
          <CardContent className="p-8 text-center text-muted-foreground font-mono text-sm">
            No messages yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2 mb-8">
          {recentMessages.map((m) => (
            <Link key={m.id} href={`/groups/${m.groupId}?msg=${m.id}`}>
              <Card className="bg-card/40 border-border/50 hover:border-primary/40 transition-colors cursor-pointer">
                <CardContent className="p-3 flex items-start gap-3">
                  <div className="font-mono text-xs text-primary shrink-0 mt-0.5">${m.groupTicker}</div>
                  <div className="flex-1 min-w-0 text-sm text-muted-foreground">
                    {m.gated ? (
                      <span className="inline-flex items-center gap-1 italic">
                        <Lock className="h-3 w-3" /> Hold ${m.groupTicker} to view
                      </span>
                    ) : m.content ? (
                      <span className="line-clamp-2 break-words">{m.content}</span>
                    ) : m.imageUrl ? (
                      <span className="italic">[image]</span>
                    ) : (
                      <span className="italic">[no content]</span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground shrink-0">
                    {new Date(m.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <h2 className="font-mono text-sm text-glow tracking-wider mb-3">HOLDINGS</h2>
      {memberships.length === 0 ? (
        <Card className="bg-card/30 border-dashed border-border/50">
          <CardContent className="p-10 text-center text-muted-foreground font-mono text-sm">
            Not holding any group coins.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {memberships.map((row) => (
            <Link key={row.group.id} href={`/groups/${row.group.id}`}>
              <Card className="bg-card/40 border-border/50 hover:border-primary/40 transition-colors cursor-pointer">
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-md bg-secondary border border-border/40 flex items-center justify-center font-mono text-xs overflow-hidden shrink-0">
                    {row.group.imageUrl ? (
                      <img
                        src={objectPathToUrl(row.group.imageUrl) || row.group.imageUrl}
                        alt={row.group.ticker}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      row.group.ticker.slice(0, 2)
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-mono font-bold">${row.group.ticker}</div>
                    <div className="text-xs text-muted-foreground truncate">{row.group.name}</div>
                  </div>
                  <div className="hidden md:grid grid-cols-3 gap-6 text-right">
                    <div>
                      <div className="text-[10px] font-mono text-muted-foreground">BPS</div>
                      <div className="font-mono text-sm">{formatBps(row.basisPoints)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-muted-foreground">EARNED</div>
                      <div className="font-mono text-sm">{formatUsd(row.lifetimeFeesUsd)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-muted-foreground">MCAP</div>
                      <div className="font-mono text-sm">{formatCompactUsd(row.group.marketCapUsd)}</div>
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

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card className="bg-card/40 border-border/50">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-mono text-muted-foreground tracking-wider">{label}</span>
          <Icon className="h-3 w-3 text-primary" />
        </div>
        <div className="text-2xl font-mono font-bold text-glow">{value}</div>
      </CardContent>
    </Card>
  );
}
