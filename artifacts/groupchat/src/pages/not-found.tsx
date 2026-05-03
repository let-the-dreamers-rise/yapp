import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Terminal, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex-1 flex items-center justify-center p-4 bg-background">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsla(var(--primary)/0.08)_0%,transparent_70%)] pointer-events-none" />
      <div className="relative z-10 text-center max-w-md">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-card/50 border border-primary/30 mb-6 box-glow">
          <Terminal className="h-8 w-8 text-primary" />
        </div>
        <div className="font-mono text-7xl font-bold text-glow text-primary mb-2">404</div>
        <h1 className="font-mono text-xl font-bold tracking-tight mb-3">SIGNAL LOST</h1>
        <p className="text-muted-foreground mb-8 font-mono text-sm">
          This terminal address is not on the protocol.
        </p>
        <Link href="/">
          <Button className="font-mono bg-primary text-primary-foreground hover:bg-primary/90 box-glow">
            <Home className="mr-2 h-4 w-4" />
            RETURN TO BASE
          </Button>
        </Link>
      </div>
    </div>
  );
}
