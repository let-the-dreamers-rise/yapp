import { useEffect } from "react";
import { useLocation } from "wouter";
import { useGetMe } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Terminal } from "lucide-react";
import { SiX } from "react-icons/si";
import { toast } from "sonner";

const X_AUTH_ERRORS: Record<string, string> = {
  denied: "You cancelled the X sign-in flow.",
  invalid_state: "Sign-in was interrupted. Please try again.",
  server_misconfigured: "X OAuth is not configured on the server.",
  session_error: "We couldn't save your session. Please try again.",
  token_error: "X rejected the sign-in. Check that the callback URL in your X app matches this server.",
};

export default function Login() {
  const [, setLocation] = useLocation();
  const { data: me } = useGetMe();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("xAuth");
    if (status && status !== "ok" && X_AUTH_ERRORS[status]) {
      toast.error(X_AUTH_ERRORS[status]);
    }
  }, []);

  useEffect(() => {
    if (me?.user) setLocation("/");
  }, [me, setLocation]);

  const startXAuth = () => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    const returnTo = `${base}/login`;
    window.location.href = `/api/auth/x/start?returnTo=${encodeURIComponent(
      returnTo,
    )}`;
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsla(var(--primary)/0.1)_0%,transparent_50%)] pointer-events-none" />

      <Card className="w-full max-w-md bg-card/80 backdrop-blur border-primary/20 shadow-2xl relative z-10">
        <CardHeader className="space-y-4 text-center">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center border border-primary/20">
            <Terminal className="h-6 w-6 text-primary" />
          </div>
          <div>
            <CardTitle className="text-2xl font-bold tracking-tight">
              Sign in to GROUPCHAT
            </CardTitle>
            <CardDescription>
              Authenticate with your X account. After signing in, link a Solana
              wallet from your profile so partner fees can be paid out to you.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            type="button"
            onClick={startXAuth}
            className="w-full font-mono font-bold bg-primary text-primary-foreground hover:bg-primary/90 box-glow"
          >
            <SiX className="mr-2 h-4 w-4" />
            Continue with X
          </Button>
          <p className="text-[11px] text-center text-muted-foreground font-mono">
            We use X OAuth 2.0 with PKCE. We never see your password.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
