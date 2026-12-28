/** Guards for what a new install starts with. Run: npm test */
import fs from "node:fs";
import { buildPlanSeed, SEED_FILE } from "./build-plan-seed";
import { loadProgram } from "./lib/program";

let failures = 0;
function check(name: string, cond: boolean) { console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; }

const seed = buildPlanSeed();
const saved = JSON.parse(fs.readFileSync(SEED_FILE, "utf8"));
check("planSeed.json matches the migrations (else run: npx tsx script/build-plan-seed.ts)", JSON.stringify(saved) === JSON.stringify(seed));
const setsOf = (v: string) => saved.exercises.filter((e: any) => e.planVariant === v).reduce((a: number, e: any) => a + e.prescribedSets, 0);
for (const v of ["standard", "recovery", "coach", "coach_recovery"]) check(`${v} plan is included`, setsOf(v) > 0);
for (const v of ["standard", "recovery"] as const) check(`${v} adds up to its live weekly total`, setsOf(v) === loadProgram(v).reduce((a, e) => a + e.sets, 0));
check("18 training phases", saved.phases.length === 18);

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll new-install checks passed");
