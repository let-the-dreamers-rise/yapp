import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  useGetMe,
  usePatchMe,
  getGetMeQueryKey,
  getGetProfileQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageUploader } from "@/components/image-uploader";
import { WalletLinkCard } from "@/components/wallet-link-card";
import { Save, ArrowRight, ExternalLink } from "lucide-react";
import { toast } from "sonner";

export default function MeProfile() {
  const { data: me, isLoading } = useGetMe();
  const patchMe = usePatchMe();
  const qc = useQueryClient();
  const [, setLocation] = useLocation();

  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (me?.user) {
      setDisplayName(me.user.displayName);
      setAvatarUrl(me.user.avatarUrl);
    }
  }, [me?.user?.id]);

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-2xl">
        <div className="h-32 animate-pulse bg-card/40 rounded-md" />
      </div>
    );
  }

  if (!me?.user) {
    return (
      <div className="container mx-auto px-4 py-24 text-center max-w-md">
        <div className="font-mono text-2xl text-glow-accent mb-3">SIGN IN REQUIRED</div>
        <p className="text-sm text-muted-foreground font-mono">Connect with X to edit your profile.</p>
        <Link href="/login">
          <Button variant="outline" size="sm" className="mt-6 font-mono">
            Sign in <ArrowRight className="ml-1 h-3 w-3" />
          </Button>
        </Link>
      </div>
    );
  }

  const user = me.user;

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const dn = displayName.trim();
    if (!dn) {
      toast.error("Display name cannot be empty");
      return;
    }
    try {
      await patchMe.mutateAsync({
        data: {
          displayName: dn,
          avatarUrl: avatarUrl,
        },
      });
      qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
      qc.invalidateQueries({ queryKey: getGetProfileQueryKey(user.xHandle) });
      setDirty(false);
      toast.success("Profile updated");
    } catch {
      toast.error("Failed to update profile");
    }
  };

  return (
    <div className="container mx-auto px-4 py-10 max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-mono text-xl font-bold text-glow tracking-wider">EDIT PROFILE</h1>
        <Link href={`/u/${user.xHandle}`}>
          <Button variant="ghost" size="sm" className="font-mono text-xs">
            View public profile <ExternalLink className="ml-1 h-3 w-3" />
          </Button>
        </Link>
      </div>

      <form onSubmit={onSave}>
        <Card className="bg-card/40 border-border/50 mb-4">
          <CardContent className="p-6 space-y-5">
            <div>
              <div className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2">
                AVATAR
              </div>
              <ImageUploader
                value={avatarUrl}
                onChange={(u) => {
                  setAvatarUrl(u);
                  setDirty(true);
                }}
                label="Upload avatar"
                shape="circle"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2 block">
                DISPLAY NAME
              </label>
              <Input
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setDirty(true);
                }}
                maxLength={64}
                className="font-mono"
                placeholder="Your name"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2 block">
                X HANDLE
              </label>
              <Input
                value={`@${user.xHandle}`}
                disabled
                className="font-mono text-muted-foreground"
              />
              <div className="text-[10px] font-mono text-muted-foreground mt-1">
                Connected via X — cannot be changed.
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="mb-4">
          <div className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2">
            ON-CHAIN IDENTITY
          </div>
          <WalletLinkCard user={user} />
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setLocation(`/u/${user.xHandle}`)}
            className="font-mono"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={patchMe.isPending || !dirty}
            className="font-mono bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Save className="h-3 w-3 mr-1" />
            {patchMe.isPending ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}
