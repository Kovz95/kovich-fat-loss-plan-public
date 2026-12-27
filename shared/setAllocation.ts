// ===================================================================
// Phase-aware set allocation.
//
// Replaces the old naive `Math.max(1, Math.round(sets * mult))` scaling,
// which had three defects:
//
//   1. Per-exercise integer rounding never hit the weekly set target.
//      36 of 47 exercises are prescribed 3 sets, and round(3 * 0.7286) = 2
//      — a 33% cut instead of the intended 27%. Cut phases delivered 93
//      sets against a 102 target (-9); the deep cut delivered 88 against
//      a 77 target (+11). Both errors pointed the wrong way: too little
//      stimulus where retention is the goal, too much fatigue where
//      recovery capacity is lowest.
//
//   2. The multiplier fell uniformly on compounds and isolation. In the
//      deep cut that meant main lifts lost 41% of their sets while
//      accessories lost 36% — compounds cut HARDER than isolation, the
//      opposite of the stated "hold intensity, trim junk volume" policy
//      and the opposite of the evidence on lean-mass sparing in a deficit.
//
//   3. Nothing stopped a muscle group from falling under its maintenance
//      volume. In every cut phase, seven groups did (lats 7.5 vs MV 11,
//      calves 6 vs 10, traps 1.5 vs 3, abs 4 vs 6, chest 9 vs 10,
//      neck 5 vs 6, forearms 4 vs 5).
//
// This module fixes all three while guaranteeing the weekly total lands
// exactly on target. It is deliberately pure and shared so the server
// (/api/exercises, /api/volume) and the client render identical numbers.
// ===================================================================

import { attribute, landmarksForPhase, type PhaseType } from "./volumeMap";

export type AllocInput = {
  id?: number | string;
  name: string;
  muscleGroup?: string | null;
  dayTemplate?: string | null;
  /** Baseline (unscaled) prescribed sets — the build-phase prescription. */
  prescribedSets?: number | null;
  isMainLift?: boolean | null;
  archived?: boolean | null;
};

/**
 * How much of the volume cut main lifts are shielded from.
 *
 * mainMult = 1 - (1 - mult) * MAIN_LIFT_PROTECTION
 *
 *   overall 0.7286 (cut)      -> mains 0.851  (~15% off vs 27% overall)
 *   overall 0.55   (deep cut) -> mains 0.753  (~25% off vs 45% overall)
 *   overall 1.0    (build)    -> mains 1.0    (no change)
 *
 * Heavy compound loading is the primary lean-mass-sparing signal in a
 * deficit, so it is the last thing that should be trimmed. The freed
 * volume comes out of isolation work instead.
 */
export const MAIN_LIFT_PROTECTION = 0.55;

/** Never let an exercise vanish from the program. */
const MIN_SETS_PER_EXERCISE = 1;

/**
 * Largest-remainder (Hare quota) apportionment.
 *
 * Distributes exactly `target` whole sets across `weights`, keeping each
 * allocation as close as possible to its ideal fractional share and
 * respecting a per-item floor. This is what makes the weekly total land
 * on target instead of drifting with per-exercise rounding.
 */
function largestRemainder(weights: number[], target: number, floor: number): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  if (totalWeight <= 0) return weights.map(() => 0);

  // Floors can't exceed the target; if they do, fall back to a flat floor.
  const minTotal = floor * n;
  if (target <= minTotal) return weights.map(() => floor);

  const ideal = weights.map((w) => (w / totalWeight) * target);
  const base = ideal.map((v) => Math.max(floor, Math.floor(v)));
  let assigned = base.reduce((a, b) => a + b, 0);

  // Rank by fractional remainder, descending. Ties break toward the larger
  // baseline prescription so heavier exercises win the spare set.
  const order = ideal
    .map((v, i) => ({ i, frac: v - Math.floor(v), w: weights[i] }))
    .sort((a, b) => b.frac - a.frac || b.w - a.w);

  const out = base.slice();
  let cursor = 0;
  // Hand out remaining sets one at a time.
  while (assigned < target) {
    out[order[cursor % n].i] += 1;
      assigned += 1;
    cursor += 1;
  }
  // If flooring overshot the target, claw back from the smallest remainders
  // (never below the floor).
  let guard = 0;
  while (assigned > target && guard < 10000) {
    guard += 1;
    let removed = false;
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k].i;
      if (out[i] > floor) {
        out[i] -= 1;
        assigned -= 1;
        removed = true;
        if (assigned === target) break;
      }
    }
    if (!removed) break;
  }
  return out;
}

/** Per-muscle total credit (direct + 0.5 * indirect), matching computeVolume. */
function muscleTotals(
  items: AllocInput[],
  sets: number[],
): Record<string, number> {
  const totals: Record<string, number> = {};
  items.forEach((ex, i) => {
    const s = sets[i];
    if (s <= 0) return;
    const { prime, sec } = attribute(ex.name, ex.muscleGroup);
    totals[prime] = (totals[prime] || 0) + s;
    for (const m of sec) totals[m] = (totals[m] || 0) + 0.5 * s;
  });
  return totals;
}

export type AllocResult = {
  /** Allocated sets, parallel to the input array. */
  sets: number[];
  targetTotal: number;
  allocatedTotal: number;
  mainMultiplier: number;
  /** Muscles still under MV after the guard ran (should normally be empty). */
  unresolvedBelowMv: string[];
  /** Number of sets moved by the MV floor guard. */
  guardMoves: number;
};

/**
 * Allocate weekly sets for a phase.
 *
 * - Weekly total is exactly round(baselineTotal * setMultiplier).
 * - Main lifts are shielded per MAIN_LIFT_PROTECTION.
 * - No muscle group is left under its phase MV while a donor exists.
 */
export function allocateSets(
  exercises: AllocInput[],
  opts: { setMultiplier?: number; phaseType?: PhaseType | null } = {},
): AllocResult {
  const mult = opts.setMultiplier ?? 1.0;
  const phaseType = opts.phaseType ?? null;

  const sets = exercises.map(() => 0);
  const liveIdx = exercises
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => !e.archived && (Number(e.prescribedSets) || 0) > 0);

  const baselineTotal = liveIdx.reduce(
    (a, { e }) => a + (Number(e.prescribedSets) || 0),
    0,
  );
  const targetTotal = Math.round(baselineTotal * mult);
  const mainMultiplier = 1 - (1 - mult) * MAIN_LIFT_PROTECTION;

  if (liveIdx.length === 0 || targetTotal <= 0) {
    return {
      sets,
      targetTotal: Math.max(0, targetTotal),
      allocatedTotal: 0,
      mainMultiplier,
      unresolvedBelowMv: [],
      guardMoves: 0,
    };
  }

  const mains = liveIdx.filter(({ e }) => !!e.isMainLift);
  const accs = liveIdx.filter(({ e }) => !e.isMainLift);

  // --- Step 1: main lifts get the protected multiplier -----------------
  const mainBaseline = mains.reduce((a, { e }) => a + (Number(e.prescribedSets) || 0), 0);
  let mainTarget = Math.round(mainBaseline * mainMultiplier);
  // Mains can never claim the whole budget, and must leave the floor for accessories.
  mainTarget = Math.min(mainTarget, targetTotal - accs.length * MIN_SETS_PER_EXERCISE);
  mainTarget = Math.max(mainTarget, Math.min(mains.length * MIN_SETS_PER_EXERCISE, targetTotal));

  const mainAlloc = largestRemainder(
    mains.map(({ e }) => Number(e.prescribedSets) || 0),
    mainTarget,
    MIN_SETS_PER_EXERCISE,
  );
  mains.forEach(({ i }, k) => (sets[i] = mainAlloc[k]));
  const mainAssigned = mainAlloc.reduce((a, b) => a + b, 0);

  // --- Step 2: accessories absorb the remaining budget ------------------
  const accTarget = Math.max(0, targetTotal - mainAssigned);
  const accAlloc = largestRemainder(
    accs.map(({ e }) => Number(e.prescribedSets) || 0),
    accTarget,
    MIN_SETS_PER_EXERCISE,
  );
  accs.forEach(({ i }, k) => (sets[i] = accAlloc[k]));

  // --- Step 3: MV floor guard ------------------------------------------
  // Move sets from the most over-supplied muscle to any muscle under its
  // phase maintenance volume. Total stays fixed, so this is a pure
  // redistribution, not a volume increase.
  let guardMoves = 0;
  const liveItems = liveIdx.map(({ e }) => e);
  const liveSetIdx = liveIdx.map(({ i }) => i);

  const MAX_GUARD_PASSES = 200;
  for (let pass = 0; pass < MAX_GUARD_PASSES; pass++) {
    const cur = liveSetIdx.map((i) => sets[i]);
    const totals = muscleTotals(liveItems, cur);

    // Neediest muscle under MV (largest shortfall first).
    let need: { muscle: string; gap: number } | null = null;
    for (const muscle of Object.keys(totals)) {
      if (!landmarksForPhase(muscle, phaseType)) continue;
      const [mv] = landmarksForPhase(muscle, phaseType);
      if (!mv) continue;
      const gap = mv - totals[muscle];
      if (gap > 0 && (!need || gap > need.gap)) need = { muscle, gap };
    }
    if (!need) break;

    // Candidate receivers: accessories whose PRIMARY muscle is the needy one.
    const receivers = liveIdx
      .map(({ e }, k) => ({ e, k, prime: attribute(e.name, e.muscleGroup).prime }))
      .filter((r) => r.prime === need!.muscle)
      .sort((a, b) => sets[liveSetIdx[a.k]] - sets[liveSetIdx[b.k]]);
    if (receivers.length === 0) break;

    // Donor: an accessory on a muscle furthest above its MV, with a set to spare.
    const donors = liveIdx
      .map(({ e }, k) => ({ e, k, prime: attribute(e.name, e.muscleGroup).prime }))
      .filter((d) => {
        if (d.e.isMainLift) return false; // never rob a compound
        if (d.prime === need!.muscle) return false;
        if (sets[liveSetIdx[d.k]] <= MIN_SETS_PER_EXERCISE) return false;
        const lm = landmarksForPhase(d.prime, phaseType);
        if (!lm) return true;
        // Only donate if it stays at or above its own MV afterwards.
        return (totals[d.prime] || 0) - 1 >= lm[0];
      })
      .sort((a, b) => {
        const sa = (totals[a.prime] || 0) - landmarksForPhase(a.prime, phaseType)[0];
        const sb = (totals[b.prime] || 0) - landmarksForPhase(b.prime, phaseType)[0];
        return sb - sa;
      });
    if (donors.length === 0) break;

    sets[liveSetIdx[donors[0].k]] -= 1;
    sets[liveSetIdx[receivers[0].k]] += 1;
    guardMoves += 1;
  }

  // --- Report -----------------------------------------------------------
  const finalTotals = muscleTotals(liveItems, liveSetIdx.map((i) => sets[i]));
  const unresolvedBelowMv = Object.keys(finalTotals).filter((m) => {
    const lm = landmarksForPhase(m, phaseType);
    return lm && lm[0] > 0 && finalTotals[m] < lm[0];
  });

  return {
    sets,
    targetTotal,
    allocatedTotal: sets.reduce((a, b) => a + b, 0),
    mainMultiplier,
    unresolvedBelowMv,
    guardMoves,
  };
}
