import { useState } from "react";
import { useListGroups, ListGroupsFilter } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { TrendingUp, Clock, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GroupCard } from "@/components/group-card";

export default function Groups() {
  const [filter, setFilter] = useState<ListGroupsFilter>("trending");
  const { data: groups, isLoading } = useListGroups({ filter });
  const { data: mineGroups } = useListGroups({ filter: "mine" });
  const heldIds = new Set((mineGroups ?? []).map((g) => g.id));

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
            <GroupCard key={group.id} group={group} isHolder={heldIds.has(group.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
