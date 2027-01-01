import { useState, useEffect, ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Moon, Sun, LogOut, Activity, CalendarDays, LineChart, Dumbbell, BookOpen, Utensils, Shield, Menu, X, Map, Link2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import ResumeSessionBanner from "@/components/ResumeSessionBanner";
import { RestTimer } from "@/components/workout/RestTimer";
import { PROTOCOL_VERSION } from "@/lib/planData";
import { NAV_ENTRIES, entryFor, type NavEntry } from "@/lib/nav";

const APP_TITLE = `Recomposition ${PROTOCOL_VERSION}`;

const ICONS: Record<string, LucideIcon> = {
  dashboard: Activity,
  "daily-log": CalendarDays,
  "weekly-review": LineChart,
  phases: Map,
  training: Dumbbell,
  connections: Link2,
  plan: BookOpen,
  nutrition: Utensils,
  rules: Shield,
};

const THEME_KEY = "theme";

function useDarkMode() {
  // Dark by default; remember an explicit choice on this device.
  const [dark, setDark] = useState<boolean>(() => {
    try { return localStorage.getItem(THEME_KEY) !== "light"; } catch { return true; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch { /* storage unavailable */ }
  }, [dark]);
  return { dark, setDark };
}

export default function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { dark, setDark } = useDarkMode();
  const [mobileOpen, setMobileOpen] = useState(false);

  // "Sign out" only means something when the server asks for a password.
  const { data: auth } = useQuery<{ passwordOn: boolean }>({ queryKey: ["/api/auth"], staleTime: Infinity });
  const signOut = useMutation({
    mutationFn: () => apiRequest("POST", "/api/logout"),
    onSuccess: () => window.location.reload(), // the server now answers with the sign-in page
  });

  // Close mobile nav on route change
  useEffect(() => { setMobileOpen(false); }, [location]);

  const trackItems = NAV_ENTRIES.filter(n => n.section === "track");
  const planItems = NAV_ENTRIES.filter(n => n.section === "plan");
  // The entry this page belongs to: itself, or the group it is a tab of.
  const current = entryFor(location);
  const navList = (items: NavEntry[]) => (
    <ul className="space-y-0.5">
      {items.map(item => {
        const Icon = ICONS[item.id];
        const active = current?.id === item.id;
        return (
          <li key={item.id}>
            <Link
              href={item.href}
              data-testid={`link-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm hover-elevate",
                active ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium" : "text-sidebar-foreground"
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Mobile top bar */}
      <header className="md:hidden fixed top-0 inset-x-0 z-40 h-14 bg-sidebar border-b border-sidebar-border flex items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="inline-block w-2 h-2 rounded-full bg-primary" />
          <span>{APP_TITLE}</span>
        </Link>
        <button
          data-testid="button-mobile-nav"
          onClick={() => setMobileOpen(v => !v)}
          className="p-2 rounded-md hover-elevate"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed md:sticky top-0 left-0 z-30 h-screen w-64 bg-sidebar border-r border-sidebar-border flex-col",
          "transition-transform duration-200",
          mobileOpen ? "translate-x-0 flex" : "-translate-x-full md:translate-x-0 md:flex hidden md:flex"
        )}
      >
        <div className="hidden md:flex h-14 items-center gap-2 px-5 border-b border-sidebar-border">
          <span className="inline-block w-2 h-2 rounded-full bg-primary" />
          <span className="font-semibold tracking-tight">{APP_TITLE}</span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6 mt-14 md:mt-0">
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground px-2 mb-2">Track</div>
            {navList(trackItems)}
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground px-2 mb-2">Plan Reference</div>
            {navList(planItems)}
          </div>
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <button
            data-testid="button-theme-toggle"
            onClick={() => setDark(v => !v)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm hover-elevate"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{dark ? "Light mode" : "Dark mode"}</span>
          </button>
          {auth?.passwordOn && (
            <button
              type="button"
              data-testid="button-sign-out"
              disabled={signOut.isPending}
              onClick={() => signOut.mutate()}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm hover-elevate"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Backdrop for mobile */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-20 bg-black/50"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main content */}
      <main className="flex-1 min-w-0 pt-14 md:pt-0">
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-10">
          <ResumeSessionBanner />
          {current?.tabs && (
            <nav
              aria-label={`${current.label} pages`}
              data-testid="hub-tabs"
              className="mb-6 flex gap-1 overflow-x-auto border-b border-border -mx-4 px-4 md:mx-0 md:px-0"
            >
              {current.tabs.map(t => {
                const active = t.href === location;
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    data-testid={`tab-${t.href.slice(1)}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0",
                      active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t.label}
                  </Link>
                );
              })}
            </nav>
          )}
          {children}
        </div>
      </main>
      {/* Floating rest timer: here, not on the tracker page, so it keeps running on every page. */}
      <RestTimer />
    </div>
  );
}
