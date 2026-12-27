// The app's navigation: nine pages, five of which group related pages as tabs.
//
// Every tab keeps the route it had as a standalone page, so links inside the
// app and old bookmarks keep working. Pure data (no icons, no React) so
// script/test-nav.ts can check it against the routes in App.tsx.

export type NavTab = { href: string; label: string };

export type NavEntry = {
  id: string;
  label: string;
  section: "track" | "plan";
  /** Where the sidebar link goes: the page itself, or the group's first tab. */
  href: string;
  /** Present when this entry groups several pages. */
  tabs?: NavTab[];
};

export const NAV_ENTRIES: NavEntry[] = [
  { id: "dashboard", label: "Dashboard", section: "track", href: "/" },
  { id: "daily-log", label: "Daily Log", section: "track", href: "/daily-log" },
  { id: "weekly-review", label: "Weekly Review", section: "track", href: "/weekly-review" },
  {
    id: "phases", label: "Phases & DEXA", section: "track", href: "/phase-tracker",
    tabs: [
      { href: "/phase-tracker", label: "Phase Tracker" },
      { href: "/empirical", label: "Empirical Plan" },
      { href: "/dexa", label: "DEXA" },
    ],
  },
  {
    id: "training", label: "Training", section: "track", href: "/workout-tracker",
    tabs: [
      { href: "/workout-tracker", label: "Workout Tracker" },
      { href: "/volume", label: "Weekly Volume" },
      { href: "/training", label: "Training Program" },
    ],
  },
  { id: "connections", label: "Connections", section: "track", href: "/connections" },
  {
    id: "plan", label: "The Plan", section: "plan", href: "/plan",
    tabs: [
      { href: "/plan", label: "Overview" },
      { href: "/tables", label: "Full Tables" },
      { href: "/loops", label: "Build Cycles" },
    ],
  },
  {
    id: "nutrition", label: "Nutrition", section: "plan", href: "/coach-meals-2027",
    tabs: [
      { href: "/coach-meals-2027", label: "Meal Plan" },
      { href: "/macros", label: "Macros & Diet" },
    ],
  },
  {
    id: "rules", label: "Rules & Recovery", section: "plan", href: "/triggers",
    tabs: [
      { href: "/triggers", label: "Triggers & Rules" },
      { href: "/hormones", label: "Hormonal Protection" },
      { href: "/caffeine", label: "Caffeine Protocol" },
    ],
  },
];

/** Routes of pages that were removed, and where their old links now land. */
export const REDIRECTS: Record<string, string> = {
  "/meals": "/coach-meals-2027",
  "/coach-meals": "/coach-meals-2027",
};

/** Every route a nav entry or one of its tabs points at. */
export function navRoutes(): string[] {
  return NAV_ENTRIES.flatMap(e => (e.tabs ? e.tabs.map(t => t.href) : [e.href]));
}

/** The nav entry a location belongs to (the page itself or one of its tabs). */
export function entryFor(location: string): NavEntry | undefined {
  return NAV_ENTRIES.find(e => e.href === location || e.tabs?.some(t => t.href === location));
}
