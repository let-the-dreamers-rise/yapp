import { objectPathToUrl } from "@/lib/upload";

export function AvatarDisplay({
  user,
  size = 36,
  className = "",
}: {
  user: { xHandle: string; displayName?: string; avatarUrl?: string | null };
  size?: number;
  className?: string;
}) {
  const url = objectPathToUrl(user.avatarUrl ?? null);
  const initials = (user.xHandle || user.displayName || "?").slice(0, 2).toUpperCase();
  return (
    <div
      className={`rounded-full bg-secondary border border-border/50 flex items-center justify-center font-mono text-xs overflow-hidden shrink-0 ${className}`}
      style={{ width: size, height: size }}
      title={`@${user.xHandle}`}
    >
      {url ? (
        <img src={url} alt={user.xHandle} className="w-full h-full object-cover" />
      ) : (
        <span style={{ fontSize: Math.max(9, Math.round(size / 3)) }}>{initials}</span>
      )}
    </div>
  );
}
