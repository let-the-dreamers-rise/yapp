import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useSearch, getSearchQueryKey } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Search, Hash, User as UserIcon, Loader2 } from "lucide-react";
import { AvatarDisplay } from "./avatar-display";

export function SearchBox({ compact = false }: { compact?: boolean }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [, setLocation] = useLocation();
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 220);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const { data, isFetching } = useSearch(
    { q: debounced || "_", limit: 6 },
    {
      query: {
        enabled: debounced.length > 0,
        queryKey: getSearchQueryKey({ q: debounced || "_", limit: 6 }),
      },
    },
  );

  const groups = debounced ? data?.groups ?? [] : [];
  const users = debounced ? data?.users ?? [] : [];
  const showResults = open && debounced.length > 0;
  const empty = showResults && !isFetching && groups.length === 0 && users.length === 0;

  const go = (path: string) => {
    setOpen(false);
    setQ("");
    setLocation(path);
  };

  return (
    <div ref={wrapperRef} className={`relative ${compact ? "w-44 md:w-56" : "w-full md:w-72"}`}>
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
      <Input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search $tickers or @handles"
        className="pl-8 h-8 text-xs font-mono bg-card/60 border-border/50"
      />
      {showResults && (
        <div className="absolute mt-1 left-0 right-0 z-50 bg-card border border-border/60 rounded-md shadow-lg overflow-hidden">
          {isFetching && (
            <div className="p-3 text-xs text-muted-foreground flex items-center gap-2 font-mono">
              <Loader2 className="h-3 w-3 animate-spin" /> Searching...
            </div>
          )}
          {empty && (
            <div className="p-3 text-xs text-muted-foreground font-mono">No matches.</div>
          )}
          {groups.length > 0 && (
            <div>
              <div className="px-3 pt-2 pb-1 text-[9px] font-mono text-muted-foreground tracking-wider">
                MARKETS
              </div>
              {groups.map((g) => (
                <button
                  type="button"
                  key={g.id}
                  onClick={() => go(`/groups/${g.id}`)}
                  className="w-full text-left flex items-center gap-2 px-3 py-2 hover:bg-secondary/40"
                >
                  <Hash className="h-3 w-3 text-primary" />
                  <span className="font-mono text-xs font-bold">${g.ticker}</span>
                  <span className="text-xs text-muted-foreground truncate">{g.name}</span>
                </button>
              ))}
            </div>
          )}
          {users.length > 0 && (
            <div>
              <div className="px-3 pt-2 pb-1 text-[9px] font-mono text-muted-foreground tracking-wider border-t border-border/30">
                USERS
              </div>
              {users.map((u) => (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => go(`/u/${u.xHandle}`)}
                  className="w-full text-left flex items-center gap-2 px-3 py-2 hover:bg-secondary/40"
                >
                  <AvatarDisplay user={u} size={20} />
                  <UserIcon className="h-3 w-3 text-accent" />
                  <span className="font-mono text-xs">@{u.xHandle}</span>
                  <span className="text-xs text-muted-foreground truncate">{u.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
