import { useState } from "react";
import { Link } from "wouter";
import { useListGroups, ListGroupsFilter } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompactUsd } from "@/lib/format";
import { Users, TrendingUp, Clock, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Groups() {
  const [filter, setFilter] = useState<ListGroupsFilter>("trending");
  const { data: groups, isLoading } = useListGroups({ filter });

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold font-mono tracking-tight text-glow">MARKETS</h1>
          <p className="text-muted-foreground">Discover and trade group coins</p>
        </div>
        
        <div className="flex bg-card/50 p-1 rounded-md border border-border/50">
          <Button 
            variant={filter === "trending" ? "default" : "ghost"} 
            size="sm" 
            onClick={() => setFilter("trending")}
            className="font-mono text-xs"
          >
            <TrendingUp className="mr-2 h-3 w-3" /> TRENDING
          </Button>
          <Button 
            variant={filter === "recent" ? "default" : "ghost"} 
            size="sm" 
            onClick={() => setFilter("recent")}
            className="font-mono text-xs"
          >
            <Clock className="mr-2 h-3 w-3" /> RECENT
          </Button>
          <Button 
            variant={filter === "mine" ? "default" : "ghost"} 
            size="sm" 
            onClick={() => setFilter("mine")}
            className="font-mono text-xs"
          >
            <UserIcon className="mr-2 h-3 w-3" /> MINE
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array(6).fill(0).map((_, i) => (
            <Card key={i} className="h-40 animate-pulse bg-card/50" />
          ))}
        </div>
      ) : groups?.length === 0 ? (
        <div className="text-center py-24 border border-dashed border-border/50 rounded-lg bg-card/10">
          <p className="text-muted-foreground font-mono">NO MARKETS FOUND</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups?.map((group) => (
            <Link key={group.id} href={`/groups/${group.id}`}>
              <Card className="hover:border-primary/50 transition-colors cursor-pointer bg-card/50 backdrop-blur group border-border/50 h-full flex flex-col">
                <CardContent className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start gap-4 mb-4">
                    <div className="w-14 h-14 rounded-full bg-secondary flex items-center justify-center font-mono font-bold text-xl border border-border group-hover:border-primary/50 transition-colors overflow-hidden shrink-0">
                      {group.imageUrl ? (
                        <img src={group.imageUrl} alt={group.ticker} className="w-full h-full object-cover" />
                      ) : (
                        group.ticker.slice(0, 2)
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="font-bold truncate text-lg">${group.ticker}</h3>
                        <span className="text-sm font-mono text-primary text-glow">{formatCompactUsd(group.priceUsd)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2">{group.name}</p>
                    </div>
                  </div>
                  
                  <div className="mt-auto grid grid-cols-2 gap-2 pt-4 border-t border-border/30">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-muted-foreground font-mono">MCAP</span>
                      <span className="text-sm font-mono font-medium">{formatCompactUsd(group.marketCapUsd)}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-muted-foreground font-mono">MEMBERS</span>
                      <span className="text-sm font-mono flex items-center gap-1">
                        <Users className="h-3 w-3 text-muted-foreground" /> {group.memberCount}
                      </span>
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
