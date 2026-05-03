import { Link, useLocation } from "wouter";
import { useGetMe, useLogout } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey } from "@workspace/api-client-react";
import { Activity, Terminal, Zap, LogOut, Trophy, Wallet } from "lucide-react";

export function TopNav() {
  const { data: me } = useGetMe();
  const logout = useLogout();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const handleLogout = async () => {
    await logout.mutateAsync(undefined);
    queryClient.setQueryData(getGetMeQueryKey(), { user: null });
    setLocation("/");
  };

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-14 items-center px-4">
        <Link href="/" className="flex items-center gap-2 mr-6 text-primary hover:text-primary/80 transition-colors">
          <Terminal className="h-5 w-5" />
          <span className="font-mono font-bold text-glow tracking-tight">GROUPCHAT</span>
        </Link>
        {me && me.bagsLiveMode === false && (
          <span
            className="mr-4 font-mono text-[9px] tracking-wider px-2 py-0.5 rounded border border-yellow-500/40 bg-yellow-500/10 text-yellow-400"
            title="On-chain actions are simulated. Set BAGS_API_KEY to enable live mode."
          >
            DEMO MODE
          </span>
        )}
        <div className="flex flex-1 items-center gap-6 text-sm font-medium">
          <Link href="/groups" className="text-muted-foreground hover:text-foreground transition-colors">
            Markets
          </Link>
          <Link href="/leaderboard" className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
            <Trophy className="h-4 w-4" />
            Leaderboard
          </Link>
          <Link href="/feed" className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
            <Activity className="h-4 w-4" />
            Live Feed
          </Link>
          {me?.user && (
            <Link href="/me/holdings" className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
              <Wallet className="h-4 w-4" />
              My Holdings
            </Link>
          )}
        </div>
        <div className="flex items-center gap-4">
          {me?.user ? (
            <>
              <div className="hidden md:flex flex-col items-end mr-4">
                <span className="text-xs font-mono text-primary text-glow">{me.user.xHandle}</span>
                <span className="text-[10px] text-muted-foreground">{me.user.displayName}</span>
              </div>
              <Link href="/groups/new">
                <Button size="sm" variant="outline" className="font-mono border-primary text-primary hover:bg-primary hover:text-primary-foreground">
                  <Zap className="mr-2 h-3 w-3" />
                  Launch Coin
                </Button>
              </Link>
              <Button size="sm" variant="ghost" onClick={handleLogout} className="text-muted-foreground hover:text-destructive">
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <Link href="/login">
              <Button size="sm" className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow">
                Connect X
              </Button>
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
