/**
 * Guards for the navigation (client/src/lib/nav.ts). Run: npm test
 *
 * The app shows nine pages; five of them group related pages as tabs. These
 * checks make sure no page can be routed without being reachable from the
 * navigation, and that links to removed pages still land somewhere real.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { NAV_ENTRIES, REDIRECTS, navRoutes, entryFor } from "../client/src/lib/nav";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "../client/src/App.tsx"), "utf8");
// Routes declared literally in App.tsx: <Route path="/x" component={...} />
const appRoutes = Array.from(app.matchAll(/<Route path="([^"]+)"/g)).map(m => m[1]);
const routes = navRoutes();

console.log("Navigation shape");
check("nine pages in the sidebar", NAV_ENTRIES.length === 9, String(NAV_ENTRIES.length));
check("entry ids are unique", new Set(NAV_ENTRIES.map(e => e.id)).size === NAV_ENTRIES.length);
check("no route appears twice", new Set(routes).size === routes.length, routes.join(" "));
check("a grouped entry opens on its first tab", NAV_ENTRIES.every(e => !e.tabs || e.tabs[0].href === e.href));
check("a group has at least two tabs", NAV_ENTRIES.every(e => !e.tabs || e.tabs.length >= 2));
check("tab labels are unique within a group", NAV_ENTRIES.every(e => !e.tabs || new Set(e.tabs.map(t => t.label)).size === e.tabs.length));

console.log("Routes and navigation agree");
const orphans = appRoutes.filter(r => !routes.includes(r));
check("every routed page is reachable from the navigation", orphans.length === 0, orphans.join(" "));
const dead = routes.filter(r => !appRoutes.includes(r));
check("every navigation link has a route", dead.length === 0, dead.join(" "));
check("found the app's routes", appRoutes.length >= 15, String(appRoutes.length));

console.log("Lookups");
check("a tab resolves to its group", entryFor("/volume")?.id === "training" && entryFor("/dexa")?.id === "phases");
check("a plain page resolves to itself", entryFor("/daily-log")?.id === "daily-log" && entryFor("/")?.id === "dashboard");
check("an unknown route resolves to nothing", entryFor("/nope") === undefined);

console.log("Removed pages");
for (const [from, to] of Object.entries(REDIRECTS)) {
  check(`${from} redirects to a live page (${to})`, routes.includes(to));
  check(`${from} is no longer a page of its own`, !routes.includes(from) && !appRoutes.includes(from));
}
check("redirects are wired into App.tsx", app.includes("REDIRECTS"));

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll navigation checks passed");
