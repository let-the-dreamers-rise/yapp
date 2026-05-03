import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TopNav } from "@/components/layout/TopNav";

import Home from "@/pages/home";
import Login from "@/pages/login";
import Groups from "@/pages/groups";
import NewGroup from "@/pages/new-group";
import GroupRoom from "@/pages/group-room";
import Feed from "@/pages/feed";
import Leaderboard from "@/pages/leaderboard";
import MyHoldings from "@/pages/my-holdings";
import Profile from "@/pages/profile";
import MeProfile from "@/pages/me-profile";
import Pitch from "@/pages/pitch";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-background text-foreground font-sans">
      <TopNav />
      <main className="flex-1 flex flex-col relative z-0">
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/login" component={Login} />
          <Route path="/groups" component={Groups} />
          <Route path="/groups/new" component={NewGroup} />
          <Route path="/groups/:id" component={GroupRoom} />
          <Route path="/feed" component={Feed} />
          <Route path="/leaderboard" component={Leaderboard} />
          <Route path="/me/holdings" component={MyHoldings} />
          <Route path="/me/profile" component={MeProfile} />
          <Route path="/u/:handle" component={Profile} />
          <Route path="/pitch" component={Pitch} />
          <Route path="/about" component={Pitch} />
          <Route component={NotFound} />
        </Switch>
      </main>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
        <SonnerToaster position="top-right" richColors closeButton />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
