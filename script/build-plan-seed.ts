/**
 * Builds server/planSeed.json: what a brand-new install starts with -- the
 * exercises of all four plans and the 18 training phases. It starts from the
 * July 2026 Standard list in server/exerciseSeed.ts and replays the same SQL files that
 * brought the live database to its current state, in memory, and checks their
 * EXPECT lines, so a new install and the live app hold the same plans.
 *
 * Run: npx tsx script/build-plan-seed.ts   (after adding a migration)
 * npm test fails if the saved file no longer matches (script/test-plan-seed.ts).
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { V97_EXERCISES } from "../server/exerciseSeed";
import { PHASE_SCHEDULE } from "../shared/phaseSchedule";

const DIR = new URL("../server/migrations/", import.meta.url);
const read = (f: string) => fs.readFileSync(new URL(f, DIR), "utf8");
export const SEED_FILE = new URL("../server/planSeed.json", import.meta.url);

const COLS = ["name", "category", "muscle_group", "equipment", "day_template", "prescribed_sets", "prescribed_reps_low", "prescribed_reps_high",
  "prescribed_rpe_low", "prescribed_rpe_high", "progression_lb", "starting_load_lb", "rest_seconds", "is_main_lift", "notes", "sort_order", "preferred_unit", "plan_variant"];
const camel = (c: string) => c.replace(/_(\w)/g, (_, l) => l.toUpperCase());

export function buildPlanSeed() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE exercises (id INTEGER PRIMARY KEY, ${COLS.join(", ")}, custom, archived INTEGER DEFAULT 0)`);
  const insert = db.prepare(`INSERT INTO exercises (${COLS.join(", ")}) VALUES (${COLS.map(() => "?").join(", ")})`);
  const add = (row: Record<string, any>) => insert.run(COLS.map(c => { const v = row[camel(c)]; return typeof v === "boolean" ? Number(v) : v ?? null; }));

  for (const e of V97_EXERCISES) add({ ...e, planVariant: "standard" });
  for (const e of JSON.parse(read("recovery_program_v32.json")).exercises) add({
    name: e.name, category: e.category, muscleGroup: e.muscle, equipment: e.equipment, dayTemplate: e.day, prescribedSets: e.sets,
    prescribedRepsLow: e.repsLo, prescribedRepsHigh: e.repsHi, restSeconds: e.rest, isMainLift: e.main, sortOrder: e.sort, planVariant: "recovery",
  });

  const files = fs.readdirSync(DIR).filter(f => f.endsWith(".sql") && f !== "exercise_resync_v31.sql")
    .sort((a, b) => Number(/_v(\d+)/.exec(a)![1]) - Number(/_v(\d+)/.exec(b)![1]));
  for (const f of files) {
    const sql = read(f);
    db.exec(sql);
    for (const m of sql.matchAll(/^--\s*EXPECT\s+(\S+):\s*(SELECT[^\n]+)$/gim)) {
      const got = String(Object.values(db.prepare(m[2].trim().replace(/;$/, "")).get() as object)[0]);
      if (got !== m[1]) throw new Error(`${f}: expected ${m[1]}, got ${got}: ${m[2]}`);
    }
  }
  const rows = db.prepare("SELECT * FROM exercises WHERE archived = 0 ORDER BY plan_variant, sort_order, id").all() as Record<string, any>[];
  const exercises = rows.map(r => Object.fromEntries(COLS.map(c => [camel(c), c === "is_main_lift" ? !!r[c] : r[c]])));

  // Phases: names, set multipliers and notes from the resync; dates come from the schedule at install time.
  const phases = [...read("exercise_resync_v31.sql").matchAll(/INSERT INTO training_phases \([^)]*\) VALUES \(\d+, '([^']+)', '([^']+)', '[\d-]+', '[\d-]+', ([\d.]+), '([^']+)', '([^']+)', \d, '([^']*)', (\d+)\)/g)]
    .map(m => ({ name: m[1], type: m[2], setMultiplier: Number(m[3]), rpeTarget: m[4], repFocus: m[5], notes: m[6], sortOrder: Number(m[7]) }));
  if (phases.map(p => p.name).join() !== PHASE_SCHEDULE.map(p => p.name).join()) throw new Error("training phases do not match the 18-phase schedule");

  return { exercises, phases };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const seed = buildPlanSeed();
  const line = (x: unknown) => `    ${JSON.stringify(x)}`;
  fs.writeFileSync(SEED_FILE, `{\n  "exercises": [\n${seed.exercises.map(line).join(",\n")}\n  ],\n  "phases": [\n${seed.phases.map(line).join(",\n")}\n  ]\n}\n`);
  console.log(`server/planSeed.json: ${seed.exercises.length} exercises, ${seed.phases.length} phases`);
}
