import { Link, useLocation } from "wouter";
import { useGetMe, useLogout } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey } from "@workspace/api-client-react";
import { Activity, Terminal, Zap, LogOut, Trophy, Wallet, Menu, ImageIcon, X as XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { NotificationBell } from "@/components/notification-bell";
import { SearchBox } from "@/components/search-box";
import { AvatarDisplay } from "@/components/avatar-display";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export function TopNav() {
  const { data: me } = useGetMe();
  const logout = useLogout();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const [avatarPromptDismissed, setAvatarPromptDismissed] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem("groupchat:avatarPromptDismissed") === "1") {
      setAvatarPromptDismissed(true);
    }
  }, []);
  const dismissAvatarPrompt = () => {
    try { localStorage.setItem("groupchat:avatarPromptDismissed", "1"); } catch { /* noop */ }
    setAvatarPromptDismissed(true);
  };
  const showAvatarPrompt =
    !!me?.user && !me.user.avatarUrl && !avatarPromptDismissed;

  const handleLogout = async () => {
    await logout.mutateAsync(undefined);
    queryClient.setQueryData(getGetMeQueryKey(), { user: null });
    setLocation("/");
  };

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-14 items-center px-3 md:px-4 gap-2 md:gap-4">
        <Link href="/" className="flex items-center gap-2 text-primary hover:text-primary/80 transition-colors">
          <Terminal className="h-5 w-5" />
          <span className="font-mono font-bold text-glow tracking-tight hidden sm:inline">GROUPCHAT</span>
        </Link>
        {me && me.bagsLiveMode === false && (
          <span
            className="font-mono text-[9px] tracking-wider px-2 py-0.5 rounded border border-yellow-500/40 bg-yellow-500/10 text-yellow-400 hidden md:inline"
            title="On-chain actions are simulated. Set BAGS_API_KEY to enable live mode."
          >
            DEMO MODE
          </span>
        )}

        <div className="hidden lg:flex items-center gap-5 text-sm font-medium ml-2">
          <Link href="/groups" className="text-muted-foreground hover:text-foreground transition-colors">
            Markets
          </Link>
          <Link href="/leaderboard" className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
            <Trophy className="h-4 w-4" /> Leaderboard
          </Link>
          <Link href="/feed" className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
            <Activity className="h-4 w-4" /> Feed
          </Link>
          {me?.user && (
            <Link href="/me/holdings" className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
              <Wallet className="h-4 w-4" /> Holdings
            </Link>
          )}
        </div>

        <div className="flex-1 flex justify-end md:justify-center">
          <SearchBox />
        </div>

        <div className="flex items-center gap-1 md:gap-2">
          {me?.user ? (
            <>
              <NotificationBell />
              <Link href="/groups/new">
                <Button size="sm" variant="outline" className="font-mono border-primary text-primary hover:bg-primary hover:text-primary-foreground hidden sm:inline-flex">
                  <Zap className="mr-1 h-3 w-3" /> Launch
                </Button>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex items-center gap-2 hover:bg-secondary/40 rounded-md p-1 transition-colors"
                  >
                    <AvatarDisplay user={me.user} size={28} />
                    <span className="hidden md:inline font-mono text-xs text-primary text-glow truncate max-w-[100px]">
                      {me.user.xHandle}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="font-mono text-xs w-56">
                  <DropdownMenuItem onClick={() => setLocation(`/u/${me.user!.xHandle}`)}>
                    My profile
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/me/profile")}>
                    Edit profile
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/me/holdings")}>
                    <Wallet className="h-3 w-3 mr-2" /> My holdings
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/groups/new")}>
                    <Zap className="h-3 w-3 mr-2" /> Launch coin
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                    <LogOut className="h-3 w-3 mr-2" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" className="lg:hidden text-muted-foreground">
                    <Menu className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="font-mono text-xs">
                  <DropdownMenuItem onClick={() => setLocation("/groups")}>Markets</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/leaderboard")}>
                    <Trophy className="h-3 w-3 mr-2" /> Leaderboard
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/feed")}>
                    <Activity className="h-3 w-3 mr-2" /> Live feed
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Link href="/groups" className="text-xs text-muted-foreground hover:text-foreground hidden sm:inline">
                Markets
              </Link>
              <Link href="/login">
                <Button size="sm" className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow">
                  Connect X
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>
      {showAvatarPrompt && (
        <div className="border-t border-primary/30 bg-primary/10">
          <div className="container mx-auto px-3 md:px-4 py-1.5 flex items-center gap-2 text-[11px] font-mono">
            <ImageIcon className="h-3 w-3 text-primary shrink-0" />
            <span className="text-primary truncate">
              Welcome @{me?.user?.xHandle}. Add a profile photo so other holders recognize you.
            </span>
            <Link href="/me/profile">
              <button
                type="button"
                className="ml-auto px-2 py-0.5 rounded border border-primary/40 text-primary hover:bg-primary/20 transition-colors shrink-0"
                onClick={dismissAvatarPrompt}
              >
                Upload now
              </button>
            </Link>
            <button
              type="button"
              onClick={dismissAvatarPrompt}
              aria-label="Dismiss"
              className="text-primary/60 hover:text-primary shrink-0"
            >
              <XIcon className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
