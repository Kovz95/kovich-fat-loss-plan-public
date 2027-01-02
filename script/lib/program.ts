// The training programs as the live DB holds them.
//   standard: the v3.1 resync (server/migrations/exercise_resync_v31.sql)
//   recovery: the snapshot server/migrations/recovery_program_v32.json
//   coach:    the coach's 2027 sheet, server/migrations/coach_program_2027_v35.sql
//             (loadCoachProgram -- as written, no later set-count migrations)
//   coach_recovery: its lumbar-recovery version, coach_recovery_program_2027_v36.sql
// plus any later set-count migrations (*_v3[2-9]*.sql, file-name order); each
// UPDATE applies to the variant named in its WHERE clause (default standard).
import fs from "node:fs";
import path from "node:path";

export type ProgramExercise = {
  id: string; name: string; day: string; sets: number; repsLo: number; repsHi: number;
  muscle: string; main: boolean; archived: boolean;
};

const DIR = new URL("../../server/migrations/", import.meta.url);

export type Variant = "standard" | "recovery";

export function loadProgram(variant: Variant = "standard"): ProgramExercise[] {
  const exs = variant === "recovery" ? loadRecoveryBase() : loadStandardBase();
  return applyLaterMigrations(exs, variant);
}

function loadRecoveryBase(): Map<string, ProgramExercise> {
  const snap = JSON.parse(fs.readFileSync(new URL("recovery_program_v32.json", DIR), "utf8"));
  const exs = new Map<string, ProgramExercise>();
  snap.exercises.forEach((e: any, i: number) => exs.set(`r${i}`, {
    id: `r${i}`, name: e.name, day: e.day, sets: e.sets, repsLo: e.repsLo, repsHi: e.repsHi,
    muscle: e.muscle, main: !!e.main, archived: false,
  }));
  return exs;
}

function loadStandardBase(): Map<string, ProgramExercise> {
  const sql = fs.readFileSync(new URL("exercise_resync_v31.sql", DIR), "utf8");
  const exs = new Map<string, ProgramExercise>();
  for (const m of sql.matchAll(/UPDATE exercises SET name='((?:[^']|'')+)', day_template='(\w+)', prescribed_sets=(\d+), prescribed_reps_low=(\d+), prescribed_reps_high=(\d+), muscle_group='([^']+)', is_main_lift=(\d), archived=(\d).*?WHERE id=(\d+);/g)) {
    exs.set(m[9], { id: m[9], name: m[1].replace(/''/g, "'"), day: m[2], sets: +m[3], repsLo: +m[4], repsHi: +m[5], muscle: m[6], main: m[7] === "1", archived: m[8] === "1" });
  }
  for (const m of sql.matchAll(/INSERT INTO exercises \(([^)]*)\)\s*(?:SELECT|VALUES)\s*\(?([^;]*)/g)) {
    const cols = m[1].split(",").map(s => s.trim());
    const vals = m[2].match(/'(?:[^']|'')*'|-?[\d.]+|NULL/g) ?? [];
    const get = (c: string) => { const v = vals[cols.indexOf(c)]; return v?.startsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : v; };
    if (!cols.includes("prescribed_sets")) continue;
    const id = String(get("id") ?? `new-${exs.size}`);
    exs.set(id, {
      id, name: String(get("name")), day: String(get("day_template")), sets: Number(get("prescribed_sets")),
      repsLo: Number(get("prescribed_reps_low")), repsHi: Number(get("prescribed_reps_high")), muscle: String(get("muscle_group")),
      main: get("is_main_lift") === "1", archived: get("archived") === "1",
    });
  }
  for (const m of sql.matchAll(/UPDATE exercises SET archived=1 WHERE id IN \(([^)]+)\)/g)) for (const id of m[1].split(",")) { const e = exs.get(id.trim()); if (e) e.archived = true; }

  return exs;
}

function applyLaterMigrations(exs: Map<string, ProgramExercise>, variant: Variant): ProgramExercise[] {
  const later = fs.readdirSync(DIR).filter(f => /_v3[2-9]\w*\.sql$|_v[4-9]\d*\w*\.sql$/.test(f)).sort();
  const live = () => [...exs.values()].filter(e => !e.archived);
  for (const f of later) {
    const text = fs.readFileSync(path.join(DIR.pathname, f), "utf8");
    for (const m of text.matchAll(/^UPDATE exercises SET prescribed_sets=(\d+) WHERE name='((?:[^']|'')+)' AND day_template='(\w+)'([^;]*);/gm)) {
      const target = /'recovery'/.test(m[4]) ? "recovery" : "standard";
      if (target !== variant) continue;
      const hits = live().filter(e => e.name === m[2].replace(/''/g, "'") && e.day === m[3]);
      if (hits.length !== 1) throw new Error(`${f}: "${m[2]}" on ${m[3]} matches ${hits.length} ${variant} exercises`);
      hits[0].sets = +m[1];
    }
  }
  return live();
}

export type CoachExercise = ProgramExercise & { notes: string; cardio: boolean; repsNull: boolean; sort: number };

/** Exercises the user added on top of the coach's sheet (coach_neck_work_v37.sql), for one coach plan. */
export function loadCoachAdditions(variant: "coach" | "coach_recovery"): CoachExercise[] {
  return parseCoachRows(fs.readFileSync(new URL("coach_neck_work_v37.sql", DIR), "utf8")).filter(r => r.variant === variant).map(r => r.ex);
}

const COACH_FILES = { coach: "coach_program_2027_v35.sql", coach_recovery: "coach_recovery_program_2027_v36.sql" } as const;

/**
 * Exercises the plan's owner swapped by hand after a coach plan was entered.
 * Each is one migration that inserts the new exercise in the old one's slot
 * (same sets, reps and position) and archives the old one. `ownerChoice` marks
 * a swap that goes against the recovery rules on purpose.
 */
export const COACH_OWNER_SWAPS = [
  {
    file: "coach_rec_day1_barbell_row_v38.sql", variant: "coach_recovery", day: "Day 1",
    from: "Chest-supported dumbbell row (cluster)", to: "Bent-over barbell row (cluster)", ownerChoice: true,
  },
  {
    file: "coach_rec_day1_single_arm_lat_pull_v39.sql", variant: "coach_recovery", day: "Day 1",
    from: "Tall-kneeling lat pull", to: "Single-arm kneeling lat pull (D-handle)", ownerChoice: false,
  },
] as const;

/** The coach plan (or its recovery version) as its migration inserts it, with the owner's later swaps applied. */
export function loadCoachProgram(variant: keyof typeof COACH_FILES = "coach"): CoachExercise[] {
  const rows = parseCoachRows(fs.readFileSync(new URL(COACH_FILES[variant], DIR), "utf8"));
  for (const r of rows) if (r.variant !== variant) throw new Error(`row is not plan_variant '${variant}': ${r.ex.name}`);
  const exs = rows.map(r => r.ex);
  for (const swap of COACH_OWNER_SWAPS) {
    if (swap.variant !== variant) continue;
    const sql = fs.readFileSync(new URL(swap.file, DIR), "utf8");
    const hits = exs.filter(e => e.name === swap.from && e.day === swap.day);
    if (hits.length !== 1) throw new Error(`${swap.file}: "${swap.from}" on ${swap.day} matches ${hits.length} ${variant} exercises`);
    // The new notes are the one long quoted string in the migration's SELECT.
    const notes = /'((?:[^']|'')*Replaces (?:[^']|'')*)'/.exec(sql)?.[1].replace(/''/g, "'");
    if (!sql.includes(`'${swap.to}'`) || !notes) throw new Error(`${swap.file}: does not insert "${swap.to}" with notes saying what it replaces`);
    hits[0].name = swap.to;
    hits[0].notes = notes;
  }
  return exs;
}

function parseCoachRows(sql: string): { variant: string; ex: CoachExercise }[] {
  const cols = (/INSERT INTO exercises \(([^)]*)\)/.exec(sql)?.[1] ?? "").split(",").map(s => s.trim());
  const out: { variant: string; ex: CoachExercise }[] = [];
  for (const line of sql.split("\n")) {
    if (!/^\s+\('/.test(line)) continue;
    const vals = line.match(/'(?:[^']|'')*'|-?[\d.]+|NULL/g) ?? [];
    if (vals.length !== cols.length) throw new Error(`coach row has ${vals.length} values for ${cols.length} columns: ${line.slice(0, 80)}`);
    const get = (c: string) => { const v = vals[cols.indexOf(c)]; return v === "NULL" ? null : v.startsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : v; };
    out.push({ variant: String(get("plan_variant")), ex: {
      id: `c${out.length}`, name: String(get("name")), day: String(get("day_template")), sets: Number(get("prescribed_sets")),
      repsLo: Number(get("prescribed_reps_low") ?? 0), repsHi: Number(get("prescribed_reps_high") ?? 0),
      repsNull: get("prescribed_reps_low") === null && get("prescribed_reps_high") === null,
      muscle: String(get("muscle_group")), main: get("is_main_lift") === "1", archived: get("archived") === "1",
      notes: String(get("notes") ?? ""), cardio: get("muscle_group") === "cardio", sort: Number(get("sort_order")),
    } });
  }
  return out;
}
