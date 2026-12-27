import { Switch, Route, Router, Redirect } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Layout from "@/components/Layout";
import Dashboard from "@/pages/Dashboard";
import DailyLog from "@/pages/DailyLog";
import WeeklyReview from "@/pages/WeeklyReview";
import Dexa from "@/pages/Dexa";
import PlanOverview from "@/pages/PlanOverview";
import ProtocolTables from "@/pages/ProtocolTables";
import Loops from "@/pages/Loops";
import Macros from "@/pages/Macros";
import CoachMeals2027 from "@/pages/CoachMeals2027";
import Training from "@/pages/Training";
import Hormones from "@/pages/Hormones";
import Caffeine from "@/pages/Caffeine";
import Triggers from "@/pages/Triggers";
import PhaseTracker from "@/pages/PhaseTracker";
import EmpiricalPlan from "@/pages/EmpiricalPlan";
import WorkoutTracker from "@/pages/WorkoutTracker";
import Volume from "@/pages/Volume";
import Connections from "@/pages/Connections";
import { REDIRECTS } from "@/lib/nav";

function AppRouter() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/daily-log" component={DailyLog} />
        <Route path="/weekly-review" component={WeeklyReview} />
        <Route path="/phase-tracker" component={PhaseTracker} />
        <Route path="/empirical" component={EmpiricalPlan} />
        <Route path="/workout-tracker" component={WorkoutTracker} />
        <Route path="/volume" component={Volume} />
        <Route path="/dexa" component={Dexa} />
        <Route path="/connections" component={Connections} />
        <Route path="/plan" component={PlanOverview} />
        <Route path="/tables" component={ProtocolTables} />
        <Route path="/loops" component={Loops} />
        <Route path="/macros" component={Macros} />
        <Route path="/coach-meals-2027" component={CoachMeals2027} />
        <Route path="/training" component={Training} />
        <Route path="/hormones" component={Hormones} />
        <Route path="/caffeine" component={Caffeine} />
        <Route path="/triggers" component={Triggers} />
        {/* Pages that were removed: old links and bookmarks land on their replacement. */}
        {Object.entries(REDIRECTS).map(([from, to]) => (
          <Route key={from} path={from}><Redirect to={to} replace /></Route>
        ))}
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router hook={useHashLocation}>
          <AppRouter />
        </Router>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
