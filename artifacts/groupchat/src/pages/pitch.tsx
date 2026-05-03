import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ShieldCheck,
  Coins,
  Shuffle,
  Activity,
  ArrowRight,
  Zap,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useGetMe } from "@workspace/api-client-react";

export default function Pitch() {
  const { data: me } = useGetMe();
  const signedIn = !!me?.user;

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl space-y-10">
      <div className="text-center space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-mono">
          <span className="w-2 h-2 rounded-full bg-primary animate-pulse-green" />
          BAGS HACKATHON · SOCIAL FINANCE TRACK
        </div>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tighter">
          The chat is the <span className="text-primary text-glow">cap table</span>.
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          Token-gated group chat where every room launches a real Bags coin
          and royalty splits rebalance weekly toward whoever actually shows
          up. Built in 30 days, on Bags, end-to-end on-chain.
        </p>
      </div>

      <Card className="bg-card/40 border-primary/30 box-glow">
        <CardContent className="p-6 space-y-3">
          <div className="text-xs font-mono text-primary tracking-wider">
            THE PROBLEM
          </div>
          <p className="text-lg">
            Group chats die for the same reason every time. Lurkers and early
            buyers extract all the value. Posters get nothing. The people who
            keep the room alive eventually leave.
          </p>
          <p className="text-sm text-muted-foreground">
            Friend.tech paid early holders. Telegram trading rooms pay nobody.
            Discord pays the platform.
          </p>
        </CardContent>
      </Card>

      <Card className="bg-card/40 border-primary/30 box-glow">
        <CardContent className="p-6 space-y-3">
          <div className="text-xs font-mono text-primary tracking-wider">
            THE SOLUTION
          </div>
          <p className="text-lg">
            <span className="text-primary text-glow font-bold">GROUPCHAT</span>{" "}
            pays the people who do the work.
          </p>
          <ul className="space-y-2 text-sm text-foreground">
            <li className="flex gap-3">
              <span className="text-primary font-mono shrink-0">01</span>
              <span>
                Anyone launches a group in 30 seconds. We mint a real token via
                the Bags SDK and embed the GROUPCHAT 500 bps partner fee in
                <code className="font-mono text-primary"> createFeeShareConfiguration</code>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="text-primary font-mono shrink-0">02</span>
              <span>
                Hold the coin to read and post. Holdings are verified on-chain
                by reading SPL balances from a linked Solana wallet.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="text-primary font-mono shrink-0">03</span>
              <span>
                Every Sunday 00:00 UTC, a cron reads the on-chain activity log
                and pushes new royalty splits via Bags admin{" "}
                <code className="font-mono text-primary">updateFeeShare</code>.
                No vote. No admin discretion. Just the formula.
              </span>
            </li>
          </ul>
          <div className="font-mono text-xs bg-background/60 border border-border/60 rounded-md p-3 text-muted-foreground space-y-1 mt-2">
            <div>score = √(min(messages, 10/hr)) × 5</div>
            <div className="pl-12">+ distinctReactors × 1.0</div>
            <div className="pl-12">+ tipsReceivedUsd × 2.0</div>
            <div className="pt-1.5 text-foreground">
              newBps = 0.7 × (score / totalScore) + 0.3 × (carry)
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/40 border-border/50">
        <CardContent className="p-6">
          <div className="text-xs font-mono text-primary tracking-wider mb-4">
            WHY THIS WINS THE BAGS TRACK
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                icon: Coins,
                title: "Real partner on Bags, not a clone",
                body: "Every launch routes 500 bps to our partner key. We earn alongside users on every swap, forever — fully Bags-native.",
              },
              {
                icon: ShieldCheck,
                title: "On-chain holder verification",
                body: "Phantom / Solflare signed-message link, then live SPL balance reads with TTL cache. Membership is reconciled from chain, not from our DB.",
              },
              {
                icon: Shuffle,
                title: "Activity settles on-chain",
                body: "Weekly cron pushes updateFeeShare via the Bags admin path. There's no off-chain payout ledger to trust.",
              },
              {
                icon: Activity,
                title: "Production-quality chat",
                body: "Replies, edits, mentions with autocomplete, reactions, tips, link previews (SSRF-hardened), image uploads, mobile sheets, full search, real-time WS.",
              },
            ].map((p) => (
              <div key={p.title} className="flex gap-3">
                <p.icon className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">{p.title}</div>
                  <p className="text-sm text-muted-foreground">{p.body}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/40 border-border/50">
        <CardContent className="p-6">
          <div className="text-xs font-mono text-primary tracking-wider mb-4">
            STACK
          </div>
          <div className="font-mono text-xs text-muted-foreground space-y-1">
            <div>frontend &nbsp;→ React, Vite, Tailwind, React Query, Framer Motion</div>
            <div>backend &nbsp;&nbsp;→ Express, WebSockets, Drizzle ORM, Postgres</div>
            <div>contract &nbsp;→ OpenAPI source of truth → generated Zod + hooks</div>
            <div>chain &nbsp;&nbsp;&nbsp;&nbsp;→ @bagsfm/bags-sdk, @solana/web3.js, @solana/spl-token</div>
            <div>auth &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;→ X OAuth 2 PKCE + Phantom signed-message wallet link</div>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-primary/10 via-card/60 to-accent/10 border-primary/30 box-glow">
        <CardContent className="p-8 text-center space-y-5">
          <div className="text-2xl md:text-3xl font-bold tracking-tight">
            Stop renting attention.{" "}
            <span className="text-primary text-glow">Own it.</span>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {signedIn ? (
              <Link href="/groups/new">
                <Button
                  size="lg"
                  className="h-12 px-8 font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
                >
                  <Zap className="mr-2 h-4 w-4" /> Launch your coin
                </Button>
              </Link>
            ) : (
              <Link href="/login">
                <Button
                  size="lg"
                  className="h-12 px-8 font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
                >
                  <Sparkles className="mr-2 h-4 w-4" /> Connect with X
                </Button>
              </Link>
            )}
            <Link href="/groups">
              <Button
                size="lg"
                variant="outline"
                className="h-12 px-8 font-mono"
              >
                <TrendingUp className="mr-2 h-4 w-4" /> Explore live markets{" "}
                <ArrowRight className="ml-2 h-3 w-3" />
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
