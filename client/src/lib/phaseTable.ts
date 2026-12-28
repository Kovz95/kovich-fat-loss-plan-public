// Rows of the app's one phase table (The Plan > Phase Table). Both forecasts share
// this shape: v1 is the plan the app runs on, v2 the optimistic reference.
// The figures come from protocolTables.ts, which npm test holds equal to PHASES.
import { PHASES, CURRENT_CUT_PHASES, LOOP_SUBPHASES, DEXA_MILESTONES, ffmiFromFfm } from "./planData";
import { PROTOCOL_TABLES } from "./protocolTables";

export type ForecastId = "v1" | "v2";

export type PhaseRow = {
  num: number; name: string; group: string; type: string;
  weekStart: number; weekEnd: number; weeks: number;
  kcal: number; tdee: number;
  /** kcal/day below maintenance; negative is a surplus. */
  deficit: number;
  /** Same, as a share of TDEE. */
  deficitPct: number;
  pace: number; adaptation: number;
  startLb: number; endLb: number; startBf: number; endBf: number; endFfm: number; ffmiRaw: number; ffmiAdj: number;
  /** Only the plan itself (v1) sets these; v2 is a forecast of outcomes. */
  protein: number | null; age: number | null; dayStructure: string | null;
};

const TIMELINE = [...CURRENT_CUT_PHASES, ...LOOP_SUBPHASES];

export function phaseRows(id: ForecastId): PhaseRow[] {
  const v = PROTOCOL_TABLES.versions.find(x => x.id === id)!;
  let bf = DEXA_MILESTONES[0].bf;
  return v.phases.map((p, i) => {
    const plan = PHASES[i];
    const ffmi = ffmiFromFfm(p.endFfm);
    const startBf = bf;
    bf = p.endBf;
    return {
      num: p.id, name: p.name, group: TIMELINE[i].loop, type: p.type.replace("_", " "),
      weekStart: p.startWeek, weekEnd: p.endWeek, weeks: p.weeks,
      kcal: p.intake, tdee: p.tdee, deficit: p.deficit, deficitPct: Math.round((p.deficit / p.tdee) * 1000) / 10,
      pace: p.rate, adaptation: p.at,
      startLb: p.startLb, endLb: p.endLb, startBf, endBf: p.endBf, endFfm: p.endFfm, ffmiRaw: ffmi.raw, ffmiAdj: ffmi.adjusted,
      protein: id === "v1" ? plan.protein : null,
      age: id === "v1" ? TIMELINE[i].age : null,
      dayStructure: id === "v1" ? plan.dayStructure : null,
    };
  });
}
