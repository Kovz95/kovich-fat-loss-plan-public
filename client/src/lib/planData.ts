// Canonical plan data — single source of truth for the UI.
// SPEC v2.1 / PROTOCOL v3.5 — the official Three-Year Recomposition Protocol.
// v3.5: §3 reorganised — §3.1 is now "Phase deficits" and the printed maintenance-
// TDEE lookup table is REMOVED, replaced by the §5 component model (Mifflin BMR +
// NEAT + walk + lift, AT-adjusted). §4 is now the authoritative "operating table":
// every phase's weekly-average and day-type intake was recalibrated UP ~30-55 kcal
// (all in carbohydrate) vs v3.3 — protein/fat and day counts unchanged. Empirical
// observed_TDEE now replaces the model after 4 weeks of paired data (no maintenance
// phase required). Spec JSON still v2.1 (phase forecast math unchanged).
// v3.3: §3.1 TDEE table re-axised — columns were "weeks of continuous deficit".
// v3.2: protein tier keys on MEASURED body fat, not phase label — the three mini-cuts
// end at 10% BF and therefore take 3.1 g/kg (was 2.8), raising them ~20-25 g each.
// Generated from /home/user/workspace/new_plan_full.json by gen_plandata.py.
// DO NOT hand-edit numbers here; regenerate from the JSON instead.
//
// Structure: 18 phases / 156 weeks / 3 build cycles.
//   Cut arc   (phases 1-9):  205.0 lb @ 24.0% -> 166.1 lb @ 10.0% (Wk 44), then a reverse diet.
//   Build arc (phases 10-18): 3 x (build -> mini-cut to 10% -> gate), ending Wk 154.
//
// Two forecast trajectories are plotted against the same 190 lb / 10.0% goal line:
//   v1 "Realistic (default)"  -> 178.8 lb / FFM 161.0 / raw FFMI 20.66 (DEFAULT)
//   v2 "Novice-favourable" -> 188.3 lb / FFM 169.4 / raw FFMI 21.76 (optimistic bracket)
// Daily targets ALWAYS come from the day-cycling table (DAY_TYPES / MACROS), never
// from a forecast: intake is a function of MEASURED weight, not of forecast weight.
//
// Adaptive thermogenesis (§5): entry 0.09, +0.0055/deficit-wk,
// -0.015/maintenance-wk, capped at 0.12 (applies to BMR + spontaneous NEAT only).
// TDEE band +/-225 kcal; TDEE is more likely overstated than understated.

import { TRACKED_LIFTS_BY_VARIANT } from "@shared/planVariant";

export type Phase = {
  id: string;
  name: string;
  type: "maintenance" | "cut" | "deep_cut" | "build";
  weekStart: number;
  weekEnd: number;
  kcal: number | null; // modelled intake (== tdee during maintenance)
  tdee: number;        // modelled TDEE
  protein: number;     // g/day floor, FFM-anchored (see PROTEIN ARITHMETIC below)
  paceLbWk: number | null;  // SIGNED: negative = losing, positive = gaining
  paceBwPct: number | null; // |pace| as % of phase-start bodyweight
  deficitPct: number | null; // deficit as % of modelled TDEE (negative = surplus)
  endLb: number;
  endBfPct: number;
  endFfmLb: number;
  stepsTarget: number;
  dayStructure: string;
  notes: string;
};

// ---------------------------------------------------------------------------
// PROTEIN ARITHMETIC (g/day per phase)
// Rule (new_plan_full.json macros.protein_g_per_kg_ffm, basis "phase-average FFM, not bodyweight"):
//   if phase is maintenance or surplus -> 2.4 ; elif body_fat_pct < 12 -> 3.1 ; else 2.8
//   g/kg tiers: maintenance/surplus 2.4 · deficit ≥ 12% BF 2.8 · deficit < 12% BF 3.1 (keys on MEASURED leanness, not phase label)
//   startFfm(phase 1) = 155.8 lb (baseline DEXA); startFfm(n) = endFfm(n-1)
//   avgFfm = (startFfm + endFfm) / 2 ; protein = round(g_per_kg * avgFfm / 2.20462)
//
// ph  name              type         startFfm  endFfm   avgFfm_lb  avgFfm_kg  g/kg     raw  ->  g
//  1  M0 discovery      maintenance     155.8   155.8     155.80     70.670    2.4  169.61  -> 170
//  2  Cut A             cut             155.8   153.7     154.75     70.194    2.8  196.54  -> 197
//  3  Gate 1            maintenance     153.7   153.7     153.70     69.717    2.4  167.32  -> 167
//  4  Cut B             cut             153.7   151.9     152.80     69.309    2.8  194.07  -> 194
//  5  Gate 2            maintenance     151.9   151.9     151.90     68.901    2.4  165.36  -> 165
//  6  Cut C             cut             151.9   150.7     151.30     68.629    2.8  192.16  -> 192
//  7  Diet break        maintenance     150.7   150.7     150.70     68.356    2.4  164.06  -> 164
//  8  Cut D -> 10%      deep_cut        150.7   149.5     150.10     68.084    3.1  211.06  -> 211
//  9  Reverse diet      maintenance     149.5   151.5     150.50     68.266    2.4  163.84  -> 164
// 10  Build 1           build           151.5   156.7     154.10     69.899    2.4  167.76  -> 168
// 11  Mini-cut 1        cut             156.7   155.5     156.10     70.806    3.1  219.50  -> 219
// 12  Gate C1           maintenance     155.5   155.5     155.50     70.534    2.4  169.28  -> 169
// 13  Build 2           build           155.5   159.9     157.70     71.532    2.4  171.68  -> 172
// 14  Mini-cut 2        cut             159.9   158.6     159.25     72.235    3.1  223.93  -> 224
// 15  Gate C2           maintenance     158.6   158.6     158.60     71.940    2.4  172.66  -> 173
// 16  Build 3           build           158.6   162.2     160.40     72.756    2.4  174.62  -> 175
// 17  Mini-cut 3        cut             162.2   161.0     161.60     73.301    3.1  227.23  -> 227
// 18  Gate C3           maintenance     161.0   161.0     161.00     73.028    2.4  175.27  -> 175
// ---------------------------------------------------------------------------

export const PHASES: Phase[] = [
  { id: "m0", name: "M0 discovery", type: "maintenance", weekStart: 1, weekEnd: 4, kcal: 3040, tdee: 3040, protein: 170, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 205.0, endBfPct: 24.0, endFfmLb: 155.8, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 3040 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 4 wk (Wk 1-4). 205.0 → 205.0 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 3040 kcal (modelled TDEE 3040). Protein 170 g/day = 2.4 g/kg × phase-average FFM 155.80 lb (70.7 kg). Day cycling (weekly avg 3040): train 3040 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 6.0% (cap 12%). Ends 205.0 lb / 24.0% BF / FFM 155.8 lb / raw FFMI 20.0. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "cut-a", name: "Cut A", type: "cut", weekStart: 5, weekEnd: 15, kcal: 2245, tdee: 2895, protein: 195, paceLbWk: -1.35, paceBwPct: 0.66, deficitPct: 22.5, endLb: 189.7, endBfPct: 19.0, endFfmLb: 153.7, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 102 weekly sets", notes: "Cut phase, 11 wk (Wk 5-15). 205.0 → 189.7 lb at a modelled -1.35 lb/wk (band 0.89-1.82 lb/wk). Deficit 650 kcal/day: intake 2245 vs modelled TDEE 2895. Protein 195 g/day (2.8 g/kg × phase-average FFM 154.75 lb (70.2 kg) = 197 g, rounded to whole meal portions). Day cycling (weekly avg 2245): train 2375 kcal ×5, rest 1915 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 6.0% (cap 12%). Ends 189.7 lb / 19.0% BF / FFM 153.7 lb / raw FFMI 19.7." },
  { id: "gate-1", name: "Gate 1", type: "maintenance", weekStart: 16, weekEnd: 17, kcal: 2855, tdee: 2855, protein: 165, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 189.7, endBfPct: 19.0, endFfmLb: 153.7, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2855 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 16-17). 189.7 → 189.7 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2855 kcal (modelled TDEE 2855). Protein 165 g/day (2.4 g/kg × phase-average FFM 153.70 lb (69.7 kg) = 167 g, rounded to whole meal portions). Day cycling (weekly avg 2855): train 2855 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 7.5% (cap 12%). Ends 189.7 lb / 19.0% BF / FFM 153.7 lb / raw FFMI 19.7. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "cut-b", name: "Cut B", type: "cut", weekStart: 18, weekEnd: 26, kcal: 2145, tdee: 2720, protein: 195, paceLbWk: -1.21, paceBwPct: 0.64, deficitPct: 21.1, endLb: 178.7, endBfPct: 15.0, endFfmLb: 151.9, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 102 weekly sets", notes: "Cut phase, 9 wk (Wk 18-26). 189.7 → 178.7 lb at a modelled -1.21 lb/wk (band 0.73-1.68 lb/wk). Deficit 575 kcal/day: intake 2145 vs modelled TDEE 2720. Protein 195 g/day (2.8 g/kg × phase-average FFM 152.80 lb (69.3 kg) = 194 g, rounded to whole meal portions). Day cycling (weekly avg 2145): train 2260 kcal ×5, rest 1855 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 8.5% (cap 12%). Ends 178.7 lb / 15.0% BF / FFM 151.9 lb / raw FFMI 19.5." },
  { id: "gate-2", name: "Gate 2", type: "maintenance", weekStart: 27, weekEnd: 29, kcal: 2725, tdee: 2725, protein: 165, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 178.7, endBfPct: 15.0, endFfmLb: 151.9, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2725 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 3 wk (Wk 27-29). 178.7 → 178.7 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2725 kcal (modelled TDEE 2725). Protein 165 g/day = 2.4 g/kg × phase-average FFM 151.90 lb (68.9 kg). Day cycling (weekly avg 2725): train 2725 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 8.8% (cap 12%). Ends 178.7 lb / 15.0% BF / FFM 151.9 lb / raw FFMI 19.5. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "cut-c", name: "Cut C", type: "cut", weekStart: 30, weekEnd: 35, kcal: 2155, tdee: 2655, protein: 190, paceLbWk: -1.05, paceBwPct: 0.59, deficitPct: 18.8, endLb: 172.3, endBfPct: 12.5, endFfmLb: 150.7, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 6 wk (Wk 30-35). 178.7 → 172.3 lb at a modelled -1.05 lb/wk (band 0.58-1.53 lb/wk). Deficit 500 kcal/day: intake 2155 vs modelled TDEE 2655. Protein 190 g/day (2.8 g/kg × phase-average FFM 151.30 lb (68.6 kg) = 192 g, rounded to whole meal portions). Day cycling (weekly avg 2155): train 2225 kcal ×4, refeed 2545 kcal ×1, rest 1815 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 8.1% (cap 12%). Ends 172.3 lb / 12.5% BF / FFM 150.7 lb / raw FFMI 19.3." },
  { id: "diet-break", name: "Diet break", type: "maintenance", weekStart: 36, weekEnd: 37, kcal: 2675, tdee: 2675, protein: 165, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 172.3, endBfPct: 12.5, endFfmLb: 150.7, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2675 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 36-37). 172.3 → 172.3 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2675 kcal (modelled TDEE 2675). Protein 165 g/day (2.4 g/kg × phase-average FFM 150.70 lb (68.4 kg) = 164 g, rounded to whole meal portions). Day cycling (weekly avg 2675): train 2675 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 8.3% (cap 12%). Ends 172.3 lb / 12.5% BF / FFM 150.7 lb / raw FFMI 19.3. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "cut-d", name: "Cut D -> 10%", type: "deep_cut", weekStart: 38, weekEnd: 44, kcal: 2165, tdee: 2590, protein: 210, paceLbWk: -0.9, paceBwPct: 0.52, deficitPct: 16.4, endLb: 166.1, endBfPct: 10.0, endFfmLb: 149.5, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 77 weekly sets", notes: "Deep cut phase, 7 wk (Wk 38-44). 172.3 → 166.1 lb at a modelled -0.90 lb/wk (band 0.42-1.38 lb/wk). Deficit 425 kcal/day: intake 2165 vs modelled TDEE 2590. Protein 210 g/day (3.1 g/kg × phase-average FFM 150.10 lb (68.1 kg) = 211 g, rounded to whole meal portions). Day cycling (weekly avg 2165): train 2245 kcal ×4, refeed 2565 kcal ×1, rest 1805 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 8.7% (cap 12%). Ends 166.1 lb / 10.0% BF / FFM 149.5 lb / raw FFMI 19.2. Deepest leanness of the cut — protein is raised to the sub-12% BF floor (3.1 g/kg) and the strength index is the halt criterion (stop if it sits below 0.95 for 3 consecutive weeks)." },
  { id: "reverse", name: "Reverse diet", type: "maintenance", weekStart: 45, weekEnd: 48, kcal: 2640, tdee: 2640, protein: 165, paceLbWk: 0.5, paceBwPct: 0.3, deficitPct: 0.0, endLb: 168.1, endBfPct: 9.9, endFfmLb: 151.5, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2640 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 4 wk (Wk 45-48). 166.1 → 168.1 lb at a modelled +0.50 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2640 kcal (modelled TDEE 2640). Protein 165 g/day (2.4 g/kg × phase-average FFM 150.50 lb (68.3 kg) = 164 g, rounded to whole meal portions). Day cycling (weekly avg 2640): train 2640 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 7.6% (cap 12%). Ends 168.1 lb / 9.9% BF / FFM 151.5 lb / raw FFMI 19.5. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "build-1", name: "Build 1", type: "build", weekStart: 49, weekEnd: 74, kcal: 3100, tdee: 2900, protein: 170, paceLbWk: 0.46, paceBwPct: 0.27, deficitPct: -6.9, endLb: 180.0, endBfPct: 12.9, endFfmLb: 156.7, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 140 weekly sets", notes: "Build phase, 26 wk (Wk 49-74). 168.1 → 180.0 lb at a modelled +0.46 lb/wk (band 0.00-0.97 lb/wk). Surplus 200 kcal/day: intake 3100 vs modelled TDEE 2900. Protein 170 g/day (2.4 g/kg × phase-average FFM 154.10 lb (69.9 kg) = 168 g, rounded to whole meal portions). Day cycling (weekly avg 3100): train 3250 kcal ×5, rest 2725 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 0% (cap 12%). Ends 180.0 lb / 12.9% BF / FFM 156.7 lb / raw FFMI 20.1." },
  { id: "minicut-1", name: "Mini-cut 1", type: "cut", weekStart: 75, weekEnd: 82, kcal: 2365, tdee: 2800, protein: 220, paceLbWk: -0.91, paceBwPct: 0.51, deficitPct: 15.5, endLb: 172.8, endBfPct: 10.0, endFfmLb: 155.5, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 8 wk (Wk 75-82). 180.0 → 172.8 lb at a modelled -0.91 lb/wk (band 0.44-1.39 lb/wk). Deficit 435 kcal/day: intake 2365 vs modelled TDEE 2800. Protein 220 g/day (3.1 g/kg × phase-average FFM 156.10 lb (70.8 kg) = 219 g, rounded to whole meal portions). Day cycling (weekly avg 2365): train 2445 kcal ×4, refeed 2765 kcal ×1, rest 2005 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.2% (cap 12%). Ends 172.8 lb / 10.0% BF / FFM 155.5 lb / raw FFMI 20.0. Ends at sub-12% body fat, so protein keys to the leanness tier (3.1 g/kg) rather than the phase label — identical lean-loss risk to a deep cut." },
  { id: "gate-c1", name: "Gate C1", type: "maintenance", weekStart: 83, weekEnd: 84, kcal: 2800, tdee: 2800, protein: 170, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 172.8, endBfPct: 10.0, endFfmLb: 155.5, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2800 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 83-84). 172.8 → 172.8 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2800 kcal (modelled TDEE 2800). Protein 170 g/day (2.4 g/kg × phase-average FFM 155.50 lb (70.5 kg) = 169 g, rounded to whole meal portions). Day cycling (weekly avg 2800): train 2800 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.9% (cap 12%). Ends 172.8 lb / 10.0% BF / FFM 155.5 lb / raw FFMI 20.0. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "build-2", name: "Build 2", type: "build", weekStart: 85, weekEnd: 108, kcal: 3140, tdee: 2940, protein: 170, paceLbWk: 0.45, paceBwPct: 0.26, deficitPct: -6.8, endLb: 183.8, endBfPct: 13.0, endFfmLb: 159.9, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 140 weekly sets", notes: "Build phase, 24 wk (Wk 85-108). 172.8 → 183.8 lb at a modelled +0.45 lb/wk (band 0.00-0.96 lb/wk). Surplus 200 kcal/day: intake 3140 vs modelled TDEE 2940. Protein 170 g/day (2.4 g/kg × phase-average FFM 157.70 lb (71.5 kg) = 172 g, rounded to whole meal portions). Day cycling (weekly avg 3140): train 3290 kcal ×5, rest 2765 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 0% (cap 12%). Ends 183.8 lb / 13.0% BF / FFM 159.9 lb / raw FFMI 20.5." },
  { id: "minicut-2", name: "Mini-cut 2", type: "cut", weekStart: 109, weekEnd: 116, kcal: 2400, tdee: 2835, protein: 225, paceLbWk: -0.91, paceBwPct: 0.5, deficitPct: 15.3, endLb: 176.3, endBfPct: 10.0, endFfmLb: 158.6, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 8 wk (Wk 109-116). 183.8 → 176.3 lb at a modelled -0.91 lb/wk (band 0.44-1.39 lb/wk). Deficit 435 kcal/day: intake 2400 vs modelled TDEE 2835. Protein 225 g/day (3.1 g/kg × phase-average FFM 159.25 lb (72.2 kg) = 224 g, rounded to whole meal portions). Day cycling (weekly avg 2400): train 2480 kcal ×4, refeed 2800 kcal ×1, rest 2040 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.2% (cap 12%). Ends 176.3 lb / 10.0% BF / FFM 158.6 lb / raw FFMI 20.4. Ends at sub-12% body fat, so protein keys to the leanness tier (3.1 g/kg) rather than the phase label — identical lean-loss risk to a deep cut." },
  { id: "gate-c2", name: "Gate C2", type: "maintenance", weekStart: 117, weekEnd: 118, kcal: 2835, tdee: 2835, protein: 175, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 176.3, endBfPct: 10.0, endFfmLb: 158.6, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2835 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 117-118). 176.3 → 176.3 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2835 kcal (modelled TDEE 2835). Protein 175 g/day (2.4 g/kg × phase-average FFM 158.60 lb (71.9 kg) = 173 g, rounded to whole meal portions). Day cycling (weekly avg 2835): train 2835 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.9% (cap 12%). Ends 176.3 lb / 10.0% BF / FFM 158.6 lb / raw FFMI 20.4. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "build-3", name: "Build 3", type: "build", weekStart: 119, weekEnd: 144, kcal: 3135, tdee: 2965, protein: 175, paceLbWk: 0.38, paceBwPct: 0.22, deficitPct: -5.7, endLb: 186.1, endBfPct: 12.9, endFfmLb: 162.2, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 140 weekly sets", notes: "Build phase, 26 wk (Wk 119-144). 176.3 → 186.1 lb at a modelled +0.38 lb/wk (band 0.00-0.88 lb/wk). Surplus 170 kcal/day: intake 3135 vs modelled TDEE 2965. Protein 175 g/day = 2.4 g/kg × phase-average FFM 160.40 lb (72.8 kg). Day cycling (weekly avg 3135): train 3285 kcal ×5, rest 2760 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 0% (cap 12%). Ends 186.1 lb / 12.9% BF / FFM 162.2 lb / raw FFMI 20.8." },
  { id: "minicut-3", name: "Mini-cut 3", type: "cut", weekStart: 145, weekEnd: 152, kcal: 2425, tdee: 2860, protein: 225, paceLbWk: -0.91, paceBwPct: 0.49, deficitPct: 15.2, endLb: 178.8, endBfPct: 10.0, endFfmLb: 161.0, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 8 wk (Wk 145-152). 186.1 → 178.8 lb at a modelled -0.91 lb/wk (band 0.44-1.39 lb/wk). Deficit 435 kcal/day: intake 2425 vs modelled TDEE 2860. Protein 225 g/day (3.1 g/kg × phase-average FFM 161.60 lb (73.3 kg) = 227 g, rounded to whole meal portions). Day cycling (weekly avg 2425): train 2505 kcal ×4, refeed 2825 kcal ×1, rest 2065 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.2% (cap 12%). Ends 178.8 lb / 10.0% BF / FFM 161.0 lb / raw FFMI 20.7. Ends at sub-12% body fat, so protein keys to the leanness tier (3.1 g/kg) rather than the phase label — identical lean-loss risk to a deep cut." },
  { id: "gate-c3", name: "Gate C3", type: "maintenance", weekStart: 153, weekEnd: 154, kcal: 2860, tdee: 2860, protein: 175, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 178.8, endBfPct: 10.0, endFfmLb: 161.0, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2860 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 153-154). 178.8 → 178.8 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2860 kcal (modelled TDEE 2860). Protein 175 g/day = 2.4 g/kg × phase-average FFM 161.00 lb (73.0 kg). Day cycling (weekly avg 2860): train 2860 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.9% (cap 12%). Ends 178.8 lb / 10.0% BF / FFM 161.0 lb / raw FFMI 20.7. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
];

export const BASELINE = {
  age: 31, heightIn: 74, weightLb: 205.0, bfPct: 24.0,
  ffmLb: 155.8, ffmiRaw: 20.0, fmLb: 49.2,
  entryAT: 0.09, bmdTscore: 1.5, dexaDate: "2026-05-26",
  stepsPerDay: 12000, sessionsPerWeek: 5, sessionMinutes: 80,
};

export const TARGET = {
  // GOAL (the line every trajectory is plotted against)
  weightLb: 190, bfPct: 10.0, ffmLb: 171.0, ffmiRaw: 21.95,
  horizonWeeks: 156, bfFloor: 10.0, bfCeiling: 13.0,
  // Bottom of the cut arc (end of "Cut D -> 10%", Wk 44) per the v1 realistic forecast
  cutBottomWeight: 166.1, cutBottomBf: 10.0, cutBottomFfm: 149.5, cutBottomWeek: 44,
  // End of the reverse diet (Wk 48)
  postReverseWeight: 168.1, postReverseBf: 9.9,
  // v1 realistic endpoint at Wk 154 — deprecated aliases kept for older callers
  predictedEndWeight: 178.8, predictedEndBf: 10.0,
  predictedEndFfm: 161.0,
  predictedFfmRetention: 103.3,
};

export const PROGRAM_START = "2026-07-20";

// Weekly training volume (sets/wk) by phase type — /tmp/protocol.txt, spec v2.1.
//
// These absolute numbers describe the STANDARD plan, whose build baseline is 140
// sets/wk. They are variant-blind: the lumbar-recovery variant carries a 145-set
// baseline, so rendering these raw under recovery contradicts the per-phase table,
// which computes from live exercise rows (header said "102 cut", table said 106).
// Prefer weeklySetTargetsFor(baselineTotal) for anything user-facing.
export const WEEKLY_SET_TARGETS = { build: 140, cut: 102, deepCut: 77, deload: 52 };

// Phase-type multipliers, derived from the standard targets so there is exactly one
// source of truth for the ratios. These match the setMultiplier values on the phase
// rows (1.0 maintenance/build, 0.7286 cut, 0.55 deep cut).
export const SET_TARGET_MULTIPLIERS = {
  build: 1,
  cut: WEEKLY_SET_TARGETS.cut / WEEKLY_SET_TARGETS.build,
  deepCut: WEEKLY_SET_TARGETS.deepCut / WEEKLY_SET_TARGETS.build,
  deload: WEEKLY_SET_TARGETS.deload / WEEKLY_SET_TARGETS.build,
} as const;

/**
 * Rewrite the "· N weekly sets" fragment in a static PHASES entry's
 * dayStructure string so it reflects the ACTIVE plan's baseline instead of the
 * standard 140-set assumption baked into planData.ts. Any text that doesn't
 * contain that fragment passes through unchanged.
 *
 * Kept as narrow as rewritePhaseNote on the server: the client-side PHASES
 * notes are dense with kcal/protein/pace/AT numbers that are NOT variant-scaled,
 * so we only touch the exact "N weekly sets" fragment.
 */
export function rewriteDayStructure(
  dayStructure: string,
  phaseType: string | undefined,
  baselineTotal: number | undefined | null,
  asWritten = false,
): string {
  if (!dayStructure) return dayStructure;
  if (!baselineTotal || baselineTotal <= 0) return dayStructure;
  const targets = weeklySetTargetsFor(baselineTotal, asWritten);
  const key: "build" | "cut" | "deepCut" | null =
    phaseType === "build" || phaseType === "maintenance"
      ? "build"
      : phaseType === "cut"
        ? "cut"
        : phaseType === "deep_cut"
          ? "deepCut"
          : null;
  if (!key) return dayStructure;
  return dayStructure.replace(/(\d+)\s+weekly\s+sets/i, `${targets[key]} weekly sets`);
}

/**
 * Weekly set targets scaled to the ACTIVE plan's baseline volume.
 *
 * Phase targets are round(baseline * setMultiplier) — the same rule the shared
 * allocator uses — so passing the live baseline total keeps prose in sync with the
 * per-phase table. Falls back to the standard numbers when the baseline has not
 * loaded yet, so a pending query renders the old values rather than zeros.
 *
 * asWritten (the coach plan, reported by /api/volume as setsAsWritten): the plan's
 * sets are not scaled by phase, so every phase type carries the same total.
 */
export function weeklySetTargetsFor(baselineTotal: number | undefined | null, asWritten = false) {
  if (!baselineTotal || baselineTotal <= 0) return { ...WEEKLY_SET_TARGETS };
  if (asWritten) {
    return { build: baselineTotal, cut: baselineTotal, deepCut: baselineTotal, deload: baselineTotal };
  }
  return {
    build: Math.round(baselineTotal * SET_TARGET_MULTIPLIERS.build),
    cut: Math.round(baselineTotal * SET_TARGET_MULTIPLIERS.cut),
    deepCut: Math.round(baselineTotal * SET_TARGET_MULTIPLIERS.deepCut),
    deload: Math.round(baselineTotal * SET_TARGET_MULTIPLIERS.deload),
  };
}
/**
 * @deprecated Use trackedLifts(variant) from @shared/planVariant instead.
 *
 * This constant is variant-blind. Four of these lifts (back squat, bent-over row,
 * standing overhead press, Romanian deadlift) do not exist in the recovery variant,
 * so rendering this list while recovery is active names contraindicated movements.
 * Two entries were also stale against the exercise catalog ("back squat" vs
 * "Back squat (high bar)", "lat pulldown (close)" vs "Lat pulldown (close, neutral
 * grip)"); both are corrected in TRACKED_LIFTS_BY_VARIANT.
 *
 * Kept only as the standard-variant alias so no existing import breaks.
 */
export const TRACKED_LIFTS = TRACKED_LIFTS_BY_VARIANT.standard;
// Conditioning prescription — one source for the Training page's weekly split and its rules text.
export const ZONE2 = { wednesdayMinutes: "40–50", sundayMinutes: "30–40", heartRate: "120–140" } as const;

export const STRENGTH_INDEX_RULE = "mean(e1RM)/phase_start ; e1RM = load*(1+reps/30) ; 3-session rolling avg";
export const STRENGTH_HALT_RULE = "strength_index < 0.95 for 3 consecutive weeks in a deficit";

// v1 Realistic — DEFAULT/primary forecast trajectory. Linear interpolation of startLb -> endLb inside each phase
// (maintenance phases are flat because start == end). The forecast ends at Wk 154;
// weeks 155-156 hold the final value so the array is exactly 156 long.
export const BW_TRAJECTORY: number[] = [
  205.0, 205.0, 205.0, 205.0,  // M0 discovery (W1-4)
  203.6, 202.2, 200.8, 199.4, 198.0, 196.7, 195.3, 193.9, 192.5, 191.1, 189.7,  // Cut A (W5-15)
  189.7, 189.7,  // Gate 1 (W16-17)
  188.5, 187.3, 186.0, 184.8, 183.6, 182.4, 181.1, 179.9, 178.7,  // Cut B (W18-26)
  178.7, 178.7, 178.7,  // Gate 2 (W27-29)
  177.6, 176.6, 175.5, 174.4, 173.4, 172.3,  // Cut C (W30-35)
  172.3, 172.3,  // Diet break (W36-37)
  171.4, 170.5, 169.6, 168.8, 167.9, 167.0, 166.1,  // Cut D -> 10% (W38-44)
  166.6, 167.1, 167.6, 168.1,  // Reverse diet (W45-48)
  168.6, 169.0, 169.5, 169.9, 170.4, 170.8, 171.3, 171.8, 172.2, 172.7, 173.1, 173.6, 174.1, 174.5, 175.0, 175.4, 175.9, 176.3, 176.8, 177.3, 177.7, 178.2, 178.6, 179.1, 179.5, 180.0,  // Build 1 (W49-74)
  179.1, 178.2, 177.3, 176.4, 175.5, 174.6, 173.7, 172.8,  // Mini-cut 1 (W75-82)
  172.8, 172.8,  // Gate C1 (W83-84)
  173.3, 173.7, 174.2, 174.6, 175.1, 175.6, 176.0, 176.5, 176.9, 177.4, 177.8, 178.3, 178.8, 179.2, 179.7, 180.1, 180.6, 181.1, 181.5, 182.0, 182.4, 182.9, 183.3, 183.8,  // Build 2 (W85-108)
  182.9, 181.9, 181.0, 180.1, 179.1, 178.2, 177.2, 176.3,  // Mini-cut 2 (W109-116)
  176.3, 176.3,  // Gate C2 (W117-118)
  176.7, 177.1, 177.4, 177.8, 178.2, 178.6, 178.9, 179.3, 179.7, 180.1, 180.4, 180.8, 181.2, 181.6, 182.0, 182.3, 182.7, 183.1, 183.5, 183.8, 184.2, 184.6, 185.0, 185.3, 185.7, 186.1,  // Build 3 (W119-144)
  185.2, 184.3, 183.4, 182.4, 181.5, 180.6, 179.7, 178.8,  // Mini-cut 3 (W145-152)
  178.8, 178.8,  // Gate C3 (W153-154)
  178.8, 178.8,  // hold (W155-156)
];

// v2 Novice-favourable — optimistic bracket only (never drives targets). Linear interpolation of startLb -> endLb inside each phase
// (maintenance phases are flat because start == end). The forecast ends at Wk 151;
// weeks 152-156 hold the final value so the array is exactly 156 long.
export const BW_TRAJECTORY_V2: number[] = [
  205.0, 205.0, 205.0, 205.0,  // M0 discovery (W1-4)
  203.8, 202.5, 201.3, 200.1, 198.8, 197.6, 196.4, 195.2, 193.9, 192.7,  // Cut A (W5-14)
  192.7, 192.7,  // Gate 1 (W15-16)
  191.5, 190.2, 189.0, 187.8, 186.6, 185.3, 184.1, 182.9,  // Cut B (W17-24)
  182.9, 182.9, 182.9,  // Gate 2 (W25-27)
  181.9, 180.9, 179.9, 178.9, 177.9, 176.9,  // Cut C (W28-33)
  176.9, 176.9,  // Diet break (W34-35)
  176.1, 175.2, 174.4, 173.5, 172.7, 171.8, 171.0,  // Cut D -> 10% (W36-42)
  171.5, 172.0, 172.5, 173.0,  // Reverse diet (W43-46)
  173.5, 174.0, 174.4, 174.9, 175.4, 175.9, 176.3, 176.8, 177.3, 177.8, 178.2, 178.7, 179.2, 179.7, 180.2, 180.6, 181.1, 181.6, 182.1, 182.5, 183.0, 183.5, 184.0, 184.4, 184.9, 185.4,  // Build 1 (W47-72)
  184.4, 183.5, 182.6, 181.6, 180.6, 179.7,  // Mini-cut 1 (W73-78)
  179.7, 179.7,  // Gate C1 (W79-80)
  180.2, 180.6, 181.1, 181.6, 182.0, 182.5, 183.0, 183.4, 183.9, 184.4, 184.8, 185.3, 185.8, 186.2, 186.7, 187.1, 187.6, 188.1, 188.5, 189.0, 189.5, 189.9, 190.4, 190.9, 191.3, 191.8,  // Build 2 (W81-106)
  190.9, 190.1, 189.2, 188.3, 187.4, 186.6, 185.7, 184.8,  // Mini-cut 2 (W107-114)
  184.8, 184.8,  // Gate C2 (W115-116)
  185.2, 185.6, 186.0, 186.4, 186.7, 187.1, 187.5, 187.9, 188.3, 188.7, 189.1, 189.5, 189.9, 190.2, 190.6, 191.0, 191.4, 191.8, 192.2, 192.6, 193.0, 193.3, 193.7, 194.1, 194.5, 194.9,  // Build 3 (W117-142)
  194.0, 193.0, 192.1, 191.1, 190.2, 189.2, 188.3,  // Mini-cut 3 (W143-149)
  188.3, 188.3,  // Gate C3 (W150-151)
  188.3, 188.3, 188.3, 188.3, 188.3,  // hold (W152-156)
];

export function getPhaseForWeek(week: number): Phase | undefined {
  return PHASES.find(p => week >= p.weekStart && week <= p.weekEnd);
}

// Plan-target macros for a given week + day kind (train vs rest).
// Pulls the exact day-type row that matches the phase for that week, so the
// Daily Log can autofill "what you'd eat if you followed the plan". Phases with
// no rest row (flat maintenance) fall back to the train row, then to MACROS.
export function getPlanMacrosForWeek(
  week: number,
  isRest: boolean,
): { kcal: number; protein: number; carb: number; fat: number } | undefined {
  const phase = getPhaseForWeek(week);
  if (!phase) return undefined;
  const wantType = isRest ? "rest" : "train";
  const rows = DAY_TYPES.filter(d => d.phase === phase.name);
  if (rows.length > 0) {
    const match = rows.find(d => d.type === wantType) ?? rows.find(d => d.type === "train") ?? rows[0];
    return { kcal: match.kcal, protein: match.protein, carb: match.carb, fat: match.fat };
  }
  const m = MACROS.find(mm => mm.phase === phase.name);
  if (m) return { kcal: m.kcal, protein: m.protein, carb: m.carb, fat: m.fat };
  const kcal = phase.kcal ?? phase.tdee;
  const protein = phase.protein;
  const fat = Math.round((kcal * 0.25) / 9);
  const carb = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { kcal, protein, carb, fat };
}

export function weekFromDate(date: Date, programStart: Date): number {
  const ms = date.getTime() - programStart.getTime();
  return Math.floor(ms / (7 * 24 * 60 * 60 * 1000)) + 1;
}

// Projected plan weight by end of a given week, from the v1 (default) trajectory.
export function projectedWeight(week: number): number {
  if (week < 1) return BASELINE.weightLb;
  if (week > BW_TRAJECTORY.length) return BW_TRAJECTORY[BW_TRAJECTORY.length - 1];
  return BW_TRAJECTORY[week - 1];
}

// Optimistic (v2) bracket for the same week — plotted alongside v1, never used for targets.
export function projectedWeightV2(week: number): number {
  if (week < 1) return BASELINE.weightLb;
  if (week > BW_TRAJECTORY_V2.length) return BW_TRAJECTORY_V2[BW_TRAJECTORY_V2.length - 1];
  return BW_TRAJECTORY_V2[week - 1];
}

// Fat-Free Mass Index from FFM (lb), using the user's height.
// raw = FFM_kg / height_m^2 ; adjusted = Kouri 1995 normalization to 1.8 m.
export function ffmiFromFfm(ffmLb: number): { raw: number; adjusted: number } {
  const hM = BASELINE.heightIn * 0.0254;
  const raw = (ffmLb * 0.453592) / (hM * hM);
  const adjusted = raw + 6.1 * (1.8 - hM);
  return { raw: Math.round(raw * 10) / 10, adjusted: Math.round(adjusted * 10) / 10 };
}

export function targetCurve(): { week: number; targetWeight: number; optimisticWeight: number; phase: string }[] {
  return Array.from({ length: BW_TRAJECTORY.length + 1 }, (_, i) => {
    const week = i;
    const phase = i === 0 ? "Baseline" : (getPhaseForWeek(i)?.name ?? "");
    return { week, targetWeight: projectedWeight(i), optimisticWeight: projectedWeightV2(i), phase };
  });
}

// ---------------------------------------------------------------------------
// FORECAST BRACKET — the two modelled versions in new_plan_full.json.
// These are NOT probability-weighted scenarios: the source data supplies two
// self-consistent forecasts (a realistic default and a novice-favourable
// optimistic bracket) and no probabilities, so none are shown.
// ---------------------------------------------------------------------------
export const ENDPOINT_SCENARIOS = [
  {
    id: "v1", label: "v1 Realistic (default)", sublabel: "Default forecast — drives every projection in this app",
    netFfmChange: "+5.2 lb vs baseline FFM 155.8",
    cutBottom: { weightLb: 166.1, ffmLb: 149.5, bfPct: 10.0, week: 44 },
    postReverse: { weightLb: 168.1, ffmLb: 151.5, bfPct: 9.9, week: 48 },
    endpoint: { weightLb: 178.8, ffmLb: 161.0, bfPct: 10.0, week: 154 },
    ffmi: { raw: 20.7, adjusted: 20.2 },
    requires: "Per-phase Forbes-tapered partitioning holds, adaptive thermogenesis tracks the modelled entry 0.09 -> cap 0.12 curve, training adherence and protein floors met, and the strength index stays at/above 0.95 in every deficit phase.",
  },
  {
    id: "v2", label: "v2 Novice-favourable", sublabel: "Optimistic bracket — plotted for reference only",
    netFfmChange: "+13.6 lb vs baseline FFM 155.8",
    cutBottom: { weightLb: 171.0, ffmLb: 153.9, bfPct: 10.0, week: 42 },
    postReverse: { weightLb: 173.0, ffmLb: 155.9, bfPct: 9.9, week: 46 },
    endpoint: { weightLb: 188.3, ffmLb: 169.4, bfPct: 10.0, week: 151 },
    ffmi: { raw: 21.7, adjusted: 21.3 },
    requires: "Requires novice-favourable partitioning: near-full FFM retention through the cut arc plus the upper end of the build-cycle FFM gains. Treat as the ceiling, not the plan.",
  },
];

// Earliest read: the Gate 1 DEXA at the end of phase 3. Compare your actual scan
// against each version's modelled Gate-1 numbers to see which bracket you are tracking.
export const SCENARIO_READ_MARKERS = [
  { id: "v1", text: "Gate 1 (end Wk 17): scale 189.7 lb, 19.0% BF, DEXA FFM 153.7 lb (raw FFMI 19.7). Cut A ran at -1.35 lb/wk on a 650 kcal deficit." },
  { id: "v2", text: "Gate 1 (end Wk 16): scale 192.7 lb, 19.0% BF, DEXA FFM 156.0 lb (raw FFMI 20.0). Cut A ran at -1.29 lb/wk on a 650 kcal deficit." },
];

// DEXA / lab checkpoints — baseline scan plus the end of every phase.
// Dates are PROGRAM_START + weekEnd; weight/BF/FFM are the v1 realistic forecast.
export const DEXA_MILESTONES = [
  { week: 0, label: "Baseline DEXA", date: "2026-05-26", weight: 205.0, bf: 24.0, ffm: 155.8 },
  { week: 4, label: "End M0 discovery", date: "2026-08-16", weight: 205.0, bf: 24.0, ffm: 155.8 },
  { week: 15, label: "End Cut A", date: "2026-11-01", weight: 189.7, bf: 19.0, ffm: 153.7 },
  { week: 17, label: "End Gate 1", date: "2026-11-15", weight: 189.7, bf: 19.0, ffm: 153.7 },
  { week: 26, label: "End Cut B", date: "2027-01-17", weight: 178.7, bf: 15.0, ffm: 151.9 },
  { week: 29, label: "End Gate 2", date: "2027-02-07", weight: 178.7, bf: 15.0, ffm: 151.9 },
  { week: 35, label: "End Cut C", date: "2027-03-21", weight: 172.3, bf: 12.5, ffm: 150.7 },
  { week: 37, label: "End Diet break", date: "2027-04-04", weight: 172.3, bf: 12.5, ffm: 150.7 },
  { week: 44, label: "End Cut D -> 10%", date: "2027-05-23", weight: 166.1, bf: 10.0, ffm: 149.5 },
  { week: 48, label: "End Reverse diet", date: "2027-06-20", weight: 168.1, bf: 9.9, ffm: 151.5 },
  { week: 74, label: "End Build 1", date: "2027-12-19", weight: 180.0, bf: 12.9, ffm: 156.7 },
  { week: 82, label: "End Mini-cut 1", date: "2028-02-13", weight: 172.8, bf: 10.0, ffm: 155.5 },
  { week: 84, label: "End Gate C1", date: "2028-02-27", weight: 172.8, bf: 10.0, ffm: 155.5 },
  { week: 108, label: "End Build 2", date: "2028-08-13", weight: 183.8, bf: 13.0, ffm: 159.9 },
  { week: 116, label: "End Mini-cut 2", date: "2028-10-08", weight: 176.3, bf: 10.0, ffm: 158.6 },
  { week: 118, label: "End Gate C2", date: "2028-10-22", weight: 176.3, bf: 10.0, ffm: 158.6 },
  { week: 144, label: "End Build 3", date: "2029-04-22", weight: 186.1, bf: 12.9, ffm: 162.2 },
  { week: 152, label: "End Mini-cut 3", date: "2029-06-17", weight: 178.8, bf: 10.0, ffm: 161.0 },
  { week: 154, label: "End Gate C3", date: "2029-07-01", weight: 178.8, bf: 10.0, ffm: 161.0 },
];

// ---------------------------------------------------------------------------
// THE 3 BUILD CYCLES (phases 10-18) — the long-term roadmap after the cut arc.
// Each cycle = build -> mini-cut back to 10% BF -> 2-week gate.
// ---------------------------------------------------------------------------
export const FUTURE_PHASES: Phase[] = [
  { id: "build-1", name: "Build 1", type: "build", weekStart: 49, weekEnd: 74, kcal: 3100, tdee: 2900, protein: 170, paceLbWk: 0.46, paceBwPct: 0.27, deficitPct: -6.9, endLb: 180.0, endBfPct: 12.9, endFfmLb: 156.7, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 140 weekly sets", notes: "Build phase, 26 wk (Wk 49-74). 168.1 → 180.0 lb at a modelled +0.46 lb/wk (band 0.00-0.97 lb/wk). Surplus 200 kcal/day: intake 3100 vs modelled TDEE 2900. Protein 170 g/day (2.4 g/kg × phase-average FFM 154.10 lb (69.9 kg) = 168 g, rounded to whole meal portions). Day cycling (weekly avg 3100): train 3250 kcal ×5, rest 2725 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 0% (cap 12%). Ends 180.0 lb / 12.9% BF / FFM 156.7 lb / raw FFMI 20.1." },
  { id: "minicut-1", name: "Mini-cut 1", type: "cut", weekStart: 75, weekEnd: 82, kcal: 2365, tdee: 2800, protein: 220, paceLbWk: -0.91, paceBwPct: 0.51, deficitPct: 15.5, endLb: 172.8, endBfPct: 10.0, endFfmLb: 155.5, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 8 wk (Wk 75-82). 180.0 → 172.8 lb at a modelled -0.91 lb/wk (band 0.44-1.39 lb/wk). Deficit 435 kcal/day: intake 2365 vs modelled TDEE 2800. Protein 220 g/day (3.1 g/kg × phase-average FFM 156.10 lb (70.8 kg) = 219 g, rounded to whole meal portions). Day cycling (weekly avg 2365): train 2445 kcal ×4, refeed 2765 kcal ×1, rest 2005 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.2% (cap 12%). Ends 172.8 lb / 10.0% BF / FFM 155.5 lb / raw FFMI 20.0. Ends at sub-12% body fat, so protein keys to the leanness tier (3.1 g/kg) rather than the phase label — identical lean-loss risk to a deep cut." },
  { id: "gate-c1", name: "Gate C1", type: "maintenance", weekStart: 83, weekEnd: 84, kcal: 2800, tdee: 2800, protein: 170, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 172.8, endBfPct: 10.0, endFfmLb: 155.5, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2800 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 83-84). 172.8 → 172.8 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2800 kcal (modelled TDEE 2800). Protein 170 g/day (2.4 g/kg × phase-average FFM 155.50 lb (70.5 kg) = 169 g, rounded to whole meal portions). Day cycling (weekly avg 2800): train 2800 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.9% (cap 12%). Ends 172.8 lb / 10.0% BF / FFM 155.5 lb / raw FFMI 20.0. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "build-2", name: "Build 2", type: "build", weekStart: 85, weekEnd: 108, kcal: 3140, tdee: 2940, protein: 170, paceLbWk: 0.45, paceBwPct: 0.26, deficitPct: -6.8, endLb: 183.8, endBfPct: 13.0, endFfmLb: 159.9, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 140 weekly sets", notes: "Build phase, 24 wk (Wk 85-108). 172.8 → 183.8 lb at a modelled +0.45 lb/wk (band 0.00-0.96 lb/wk). Surplus 200 kcal/day: intake 3140 vs modelled TDEE 2940. Protein 170 g/day (2.4 g/kg × phase-average FFM 157.70 lb (71.5 kg) = 172 g, rounded to whole meal portions). Day cycling (weekly avg 3140): train 3290 kcal ×5, rest 2765 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 0% (cap 12%). Ends 183.8 lb / 13.0% BF / FFM 159.9 lb / raw FFMI 20.5." },
  { id: "minicut-2", name: "Mini-cut 2", type: "cut", weekStart: 109, weekEnd: 116, kcal: 2400, tdee: 2835, protein: 225, paceLbWk: -0.91, paceBwPct: 0.5, deficitPct: 15.3, endLb: 176.3, endBfPct: 10.0, endFfmLb: 158.6, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 8 wk (Wk 109-116). 183.8 → 176.3 lb at a modelled -0.91 lb/wk (band 0.44-1.39 lb/wk). Deficit 435 kcal/day: intake 2400 vs modelled TDEE 2835. Protein 225 g/day (3.1 g/kg × phase-average FFM 159.25 lb (72.2 kg) = 224 g, rounded to whole meal portions). Day cycling (weekly avg 2400): train 2480 kcal ×4, refeed 2800 kcal ×1, rest 2040 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.2% (cap 12%). Ends 176.3 lb / 10.0% BF / FFM 158.6 lb / raw FFMI 20.4. Ends at sub-12% body fat, so protein keys to the leanness tier (3.1 g/kg) rather than the phase label — identical lean-loss risk to a deep cut." },
  { id: "gate-c2", name: "Gate C2", type: "maintenance", weekStart: 117, weekEnd: 118, kcal: 2835, tdee: 2835, protein: 175, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 176.3, endBfPct: 10.0, endFfmLb: 158.6, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2835 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 117-118). 176.3 → 176.3 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2835 kcal (modelled TDEE 2835). Protein 175 g/day (2.4 g/kg × phase-average FFM 158.60 lb (71.9 kg) = 173 g, rounded to whole meal portions). Day cycling (weekly avg 2835): train 2835 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.9% (cap 12%). Ends 176.3 lb / 10.0% BF / FFM 158.6 lb / raw FFMI 20.4. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
  { id: "build-3", name: "Build 3", type: "build", weekStart: 119, weekEnd: 144, kcal: 3135, tdee: 2965, protein: 175, paceLbWk: 0.38, paceBwPct: 0.22, deficitPct: -5.7, endLb: 186.1, endBfPct: 12.9, endFfmLb: 162.2, stepsTarget: 12000, dayStructure: "5-day lifting split · 5× train / 2× rest · 140 weekly sets", notes: "Build phase, 26 wk (Wk 119-144). 176.3 → 186.1 lb at a modelled +0.38 lb/wk (band 0.00-0.88 lb/wk). Surplus 170 kcal/day: intake 3135 vs modelled TDEE 2965. Protein 175 g/day = 2.4 g/kg × phase-average FFM 160.40 lb (72.8 kg). Day cycling (weekly avg 3135): train 3285 kcal ×5, rest 2760 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 0% (cap 12%). Ends 186.1 lb / 12.9% BF / FFM 162.2 lb / raw FFMI 20.8." },
  { id: "minicut-3", name: "Mini-cut 3", type: "cut", weekStart: 145, weekEnd: 152, kcal: 2425, tdee: 2860, protein: 225, paceLbWk: -0.91, paceBwPct: 0.49, deficitPct: 15.2, endLb: 178.8, endBfPct: 10.0, endFfmLb: 161.0, stepsTarget: 12000, dayStructure: "5-day lifting split · 4× train / 1× refeed / 2× rest · 102 weekly sets", notes: "Cut phase, 8 wk (Wk 145-152). 186.1 → 178.8 lb at a modelled -0.91 lb/wk (band 0.44-1.39 lb/wk). Deficit 435 kcal/day: intake 2425 vs modelled TDEE 2860. Protein 225 g/day (3.1 g/kg × phase-average FFM 161.60 lb (73.3 kg) = 227 g, rounded to whole meal portions). Day cycling (weekly avg 2425): train 2505 kcal ×4, refeed 2825 kcal ×1, rest 2065 kcal ×2. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.2% (cap 12%). Ends 178.8 lb / 10.0% BF / FFM 161.0 lb / raw FFMI 20.7. Ends at sub-12% body fat, so protein keys to the leanness tier (3.1 g/kg) rather than the phase label — identical lean-loss risk to a deep cut." },
  { id: "gate-c3", name: "Gate C3", type: "maintenance", weekStart: 153, weekEnd: 154, kcal: 2860, tdee: 2860, protein: 175, paceLbWk: 0.0, paceBwPct: 0.0, deficitPct: 0.0, endLb: 178.8, endBfPct: 10.0, endFfmLb: 161.0, stepsTarget: 12000, dayStructure: "5-day lifting split · flat 2860 kcal on all 7 days · 140 weekly sets", notes: "Maintenance phase, 2 wk (Wk 153-154). 178.8 → 178.8 lb at a modelled +0.00 lb/wk (band 0.00-0.00 lb/wk). Eat at maintenance 2860 kcal (modelled TDEE 2860). Protein 175 g/day = 2.4 g/kg × phase-average FFM 161.00 lb (73.0 kg). Day cycling (weekly avg 2860): train 2860 kcal ×7. Steps target 12000/day. Modelled adaptive thermogenesis at phase end 2.9% (cap 12%). Ends 178.8 lb / 10.0% BF / FFM 161.0 lb / raw FFMI 20.7. Gate: DEXA + full lab panel. Re-baseline TDEE empirically before the next phase — after 4 weeks of paired intake+trend data the observed TDEE replaces the model." },
];

// Checkpoints for FUTURE_PHASES — index-aligned 1:1 with the array above.
export const FUTURE_MILESTONES = [
  { week: 74, label: "End Build 1", date: "2027-12-19", weight: 180.0, bf: 12.9, ffm: 156.7 },
  { week: 82, label: "End Mini-cut 1", date: "2028-02-13", weight: 172.8, bf: 10.0, ffm: 155.5 },
  { week: 84, label: "End Gate C1", date: "2028-02-27", weight: 172.8, bf: 10.0, ffm: 155.5 },
  { week: 108, label: "End Build 2", date: "2028-08-13", weight: 183.8, bf: 13.0, ffm: 159.9 },
  { week: 116, label: "End Mini-cut 2", date: "2028-10-08", weight: 176.3, bf: 10.0, ffm: 158.6 },
  { week: 118, label: "End Gate C2", date: "2028-10-22", weight: 176.3, bf: 10.0, ffm: 158.6 },
  { week: 144, label: "End Build 3", date: "2029-04-22", weight: 186.1, bf: 12.9, ffm: 162.2 },
  { week: 152, label: "End Mini-cut 3", date: "2029-06-17", weight: 178.8, bf: 10.0, ffm: 161.0 },
  { week: 154, label: "End Gate C3", date: "2029-07-01", weight: 178.8, bf: 10.0, ffm: 161.0 },
];

// One row per build cycle: peak of the build, the 10% mini-cut landing, and FFMI there.
export const LONGTERM_LOOPS = [
  { loop: "Cycle 1", endDate: "2028-02", bulkPeakWeight: 180.0, cutWeight: 172.8, ffm: 155.5, ffmiRaw: 20.0, ffmiAdj: 19.5, note: "Build 1: 168.1 → 180.0 lb over 26 wk on a 200 kcal/day surplus (+0.46 lb/wk), peaking 12.9% BF. Mini-cut 1 then strips 7.2 lb over 8 wk (-0.91 lb/wk, 435 kcal deficit) back to 10.0% BF at 172.8 lb. Net FFM across the cycle +4.0 lb → 155.5 lb (raw FFMI 20.0). Gate C1 holds 2 wk at maintenance 2800 kcal with DEXA + labs before the next build." },
  { loop: "Cycle 2", endDate: "2028-10", bulkPeakWeight: 183.8, cutWeight: 176.3, ffm: 158.6, ffmiRaw: 20.4, ffmiAdj: 19.9, note: "Build 2: 172.8 → 183.8 lb over 24 wk on a 200 kcal/day surplus (+0.45 lb/wk), peaking 13.0% BF. Mini-cut 2 then strips 7.5 lb over 8 wk (-0.91 lb/wk, 435 kcal deficit) back to 10.0% BF at 176.3 lb. Net FFM across the cycle +3.1 lb → 158.6 lb (raw FFMI 20.4). Gate C2 holds 2 wk at maintenance 2835 kcal with DEXA + labs before the next build." },
  { loop: "Cycle 3", endDate: "2029-07", bulkPeakWeight: 186.1, cutWeight: 178.8, ffm: 161.0, ffmiRaw: 20.7, ffmiAdj: 20.2, note: "Build 3: 176.3 → 186.1 lb over 26 wk on a 170 kcal/day surplus (+0.38 lb/wk), peaking 12.9% BF. Mini-cut 3 then strips 7.3 lb over 8 wk (-0.91 lb/wk, 435 kcal deficit) back to 10.0% BF at 178.8 lb. Net FFM across the cycle +2.4 lb → 161.0 lb (raw FFMI 20.7). Gate C3 holds 2 wk at maintenance 2860 kcal with DEXA + labs before the next build." },
];

// The cut arc (phases 1-9) in the same shape as the build cycles, so the roadmap
// reads as one continuous 156-week timeline.
export const CURRENT_CUT_PHASES = [
  { loop: "Cut arc", phase: "M0 discovery", weeks: 4, start: "2026-07", end: "2026-08", age: 31, startW: 205.0, endW: 205.0, startBf: 24.0, endBf: 24.0, ffm: 155.8, ffmiRaw: 20.0, ffmiAdj: 19.5, kcal: 3040, protein: 170, pace: "+0.00" },
  { loop: "Cut arc", phase: "Cut A", weeks: 11, start: "2026-08", end: "2026-11", age: 31, startW: 205.0, endW: 189.7, startBf: 24.0, endBf: 19.0, ffm: 153.7, ffmiRaw: 19.7, ffmiAdj: 19.2, kcal: 2245, protein: 195, pace: "-1.35" },
  { loop: "Cut arc", phase: "Gate 1", weeks: 2, start: "2026-11", end: "2026-11", age: 31, startW: 189.7, endW: 189.7, startBf: 19.0, endBf: 19.0, ffm: 153.7, ffmiRaw: 19.7, ffmiAdj: 19.2, kcal: 2855, protein: 165, pace: "+0.00" },
  { loop: "Cut arc", phase: "Cut B", weeks: 9, start: "2026-11", end: "2027-01", age: 31, startW: 189.7, endW: 178.7, startBf: 19.0, endBf: 15.0, ffm: 151.9, ffmiRaw: 19.5, ffmiAdj: 19.0, kcal: 2145, protein: 195, pace: "-1.21" },
  { loop: "Cut arc", phase: "Gate 2", weeks: 3, start: "2027-01", end: "2027-02", age: 31, startW: 178.7, endW: 178.7, startBf: 15.0, endBf: 15.0, ffm: 151.9, ffmiRaw: 19.5, ffmiAdj: 19.0, kcal: 2725, protein: 165, pace: "+0.00" },
  { loop: "Cut arc", phase: "Cut C", weeks: 6, start: "2027-02", end: "2027-03", age: 31, startW: 178.7, endW: 172.3, startBf: 15.0, endBf: 12.5, ffm: 150.7, ffmiRaw: 19.3, ffmiAdj: 18.9, kcal: 2155, protein: 190, pace: "-1.05" },
  { loop: "Cut arc", phase: "Diet break", weeks: 2, start: "2027-03", end: "2027-04", age: 31, startW: 172.3, endW: 172.3, startBf: 12.5, endBf: 12.5, ffm: 150.7, ffmiRaw: 19.3, ffmiAdj: 18.9, kcal: 2675, protein: 165, pace: "+0.00" },
  { loop: "Cut arc", phase: "Cut D -> 10%", weeks: 7, start: "2027-04", end: "2027-05", age: 31, startW: 172.3, endW: 166.1, startBf: 12.5, endBf: 10.0, ffm: 149.5, ffmiRaw: 19.2, ffmiAdj: 18.7, kcal: 2165, protein: 210, pace: "-0.90" },
  { loop: "Cut arc", phase: "Reverse diet", weeks: 4, start: "2027-05", end: "2027-06", age: 31, startW: 166.1, endW: 168.1, startBf: 10.0, endBf: 9.9, ffm: 151.5, ffmiRaw: 19.5, ffmiAdj: 19.0, kcal: 2640, protein: 165, pace: "+0.50" },
];

// The build arc (phases 10-18) broken out by cycle.
export const LOOP_SUBPHASES = [
  { loop: "Cycle 1", phase: "Build 1", weeks: 26, start: "2027-06", end: "2027-12", age: 31, startW: 168.1, endW: 180.0, startBf: 9.9, endBf: 12.9, ffm: 156.7, ffmiRaw: 20.1, ffmiAdj: 19.6, kcal: 3100, protein: 170, pace: "+0.46" },
  { loop: "Cycle 1", phase: "Mini-cut 1", weeks: 8, start: "2027-12", end: "2028-02", age: 32, startW: 180.0, endW: 172.8, startBf: 12.9, endBf: 10.0, ffm: 155.5, ffmiRaw: 20.0, ffmiAdj: 19.5, kcal: 2365, protein: 220, pace: "-0.91" },
  { loop: "Cycle 1", phase: "Gate C1", weeks: 2, start: "2028-02", end: "2028-02", age: 32, startW: 172.8, endW: 172.8, startBf: 10.0, endBf: 10.0, ffm: 155.5, ffmiRaw: 20.0, ffmiAdj: 19.5, kcal: 2800, protein: 170, pace: "+0.00" },
  { loop: "Cycle 2", phase: "Build 2", weeks: 24, start: "2028-02", end: "2028-08", age: 32, startW: 172.8, endW: 183.8, startBf: 10.0, endBf: 13.0, ffm: 159.9, ffmiRaw: 20.5, ffmiAdj: 20.0, kcal: 3140, protein: 170, pace: "+0.45" },
  { loop: "Cycle 2", phase: "Mini-cut 2", weeks: 8, start: "2028-08", end: "2028-10", age: 33, startW: 183.8, endW: 176.3, startBf: 13.0, endBf: 10.0, ffm: 158.6, ffmiRaw: 20.4, ffmiAdj: 19.9, kcal: 2400, protein: 225, pace: "-0.91" },
  { loop: "Cycle 2", phase: "Gate C2", weeks: 2, start: "2028-10", end: "2028-10", age: 33, startW: 176.3, endW: 176.3, startBf: 10.0, endBf: 10.0, ffm: 158.6, ffmiRaw: 20.4, ffmiAdj: 19.9, kcal: 2835, protein: 175, pace: "+0.00" },
  { loop: "Cycle 3", phase: "Build 3", weeks: 26, start: "2028-10", end: "2029-04", age: 33, startW: 176.3, endW: 186.1, startBf: 10.0, endBf: 12.9, ffm: 162.2, ffmiRaw: 20.8, ffmiAdj: 20.3, kcal: 3135, protein: 175, pace: "+0.38" },
  { loop: "Cycle 3", phase: "Mini-cut 3", weeks: 8, start: "2029-04", end: "2029-06", age: 33, startW: 186.1, endW: 178.8, startBf: 12.9, endBf: 10.0, ffm: 161.0, ffmiRaw: 20.7, ffmiAdj: 20.2, kcal: 2425, protein: 225, pace: "-0.91" },
  { loop: "Cycle 3", phase: "Gate C3", weeks: 2, start: "2029-06", end: "2029-07", age: 33, startW: 178.8, endW: 178.8, startBf: 10.0, endBf: 10.0, ffm: 161.0, ffmiRaw: 20.7, ffmiAdj: 20.2, kcal: 2860, protein: 175, pace: "+0.00" },
];

export type LoopPart = {
  phase: string; kind: "bulk" | "minicut" | "gate"; weeks: number;
  start: string; end: string; startW: number; endW: number;
  startBf: number; endBf: number; ffm: number; ffmiRaw: number; ffmiAdj: number;
  kcal: number; protein: number; pace: string; weekStart: number; weekEnd: number;
};
export type LoopArch = {
  loop: string; ageStart: number;
  startW: number; peakW: number; cutW: number; netFfm: number;
  cutFfm: number; cutFfmiRaw: number; cutFfmiAdj: number; parts: LoopPart[];
};

// Full internal structure of each build cycle, straight from the v1 phase table.
export const LOOP_ARCHITECTURE: LoopArch[] = [
  {
    loop: "Cycle 1", ageStart: 31,
    startW: 168.1, peakW: 180.0, cutW: 172.8, netFfm: 4.0, cutFfm: 155.5, cutFfmiRaw: 20.0, cutFfmiAdj: 19.5,
    parts: [
      { phase: "Build 1", kind: "bulk", weeks: 26, start: "2027-06", end: "2027-12", startW: 168.1, endW: 180.0, startBf: 9.9, endBf: 12.9, ffm: 156.7, ffmiRaw: 20.1, ffmiAdj: 19.6, kcal: 3100, protein: 170, pace: "+0.46", weekStart: 49, weekEnd: 74 },
      { phase: "Mini-cut 1", kind: "minicut", weeks: 8, start: "2027-12", end: "2028-02", startW: 180.0, endW: 172.8, startBf: 12.9, endBf: 10.0, ffm: 155.5, ffmiRaw: 20.0, ffmiAdj: 19.5, kcal: 2365, protein: 220, pace: "-0.91", weekStart: 75, weekEnd: 82 },
      { phase: "Gate C1", kind: "gate", weeks: 2, start: "2028-02", end: "2028-02", startW: 172.8, endW: 172.8, startBf: 10.0, endBf: 10.0, ffm: 155.5, ffmiRaw: 20.0, ffmiAdj: 19.5, kcal: 2800, protein: 170, pace: "+0.00", weekStart: 83, weekEnd: 84 },
    ],
  },
  {
    loop: "Cycle 2", ageStart: 32,
    startW: 172.8, peakW: 183.8, cutW: 176.3, netFfm: 3.1, cutFfm: 158.6, cutFfmiRaw: 20.4, cutFfmiAdj: 19.9,
    parts: [
      { phase: "Build 2", kind: "bulk", weeks: 24, start: "2028-02", end: "2028-08", startW: 172.8, endW: 183.8, startBf: 10.0, endBf: 13.0, ffm: 159.9, ffmiRaw: 20.5, ffmiAdj: 20.0, kcal: 3140, protein: 170, pace: "+0.45", weekStart: 85, weekEnd: 108 },
      { phase: "Mini-cut 2", kind: "minicut", weeks: 8, start: "2028-08", end: "2028-10", startW: 183.8, endW: 176.3, startBf: 13.0, endBf: 10.0, ffm: 158.6, ffmiRaw: 20.4, ffmiAdj: 19.9, kcal: 2400, protein: 225, pace: "-0.91", weekStart: 109, weekEnd: 116 },
      { phase: "Gate C2", kind: "gate", weeks: 2, start: "2028-10", end: "2028-10", startW: 176.3, endW: 176.3, startBf: 10.0, endBf: 10.0, ffm: 158.6, ffmiRaw: 20.4, ffmiAdj: 19.9, kcal: 2835, protein: 175, pace: "+0.00", weekStart: 117, weekEnd: 118 },
    ],
  },
  {
    loop: "Cycle 3", ageStart: 33,
    startW: 176.3, peakW: 186.1, cutW: 178.8, netFfm: 2.4, cutFfm: 161.0, cutFfmiRaw: 20.7, cutFfmiAdj: 20.2,
    parts: [
      { phase: "Build 3", kind: "bulk", weeks: 26, start: "2028-10", end: "2029-04", startW: 176.3, endW: 186.1, startBf: 10.0, endBf: 12.9, ffm: 162.2, ffmiRaw: 20.8, ffmiAdj: 20.3, kcal: 3135, protein: 175, pace: "+0.38", weekStart: 119, weekEnd: 144 },
      { phase: "Mini-cut 3", kind: "minicut", weeks: 8, start: "2029-04", end: "2029-06", startW: 186.1, endW: 178.8, startBf: 12.9, endBf: 10.0, ffm: 161.0, ffmiRaw: 20.7, ffmiAdj: 20.2, kcal: 2425, protein: 225, pace: "-0.91", weekStart: 145, weekEnd: 152 },
      { phase: "Gate C3", kind: "gate", weeks: 2, start: "2029-06", end: "2029-07", startW: 178.8, endW: 178.8, startBf: 10.0, endBf: 10.0, ffm: 161.0, ffmiRaw: 20.7, ffmiAdj: 20.2, kcal: 2860, protein: 175, pace: "+0.00", weekStart: 153, weekEnd: 154 },
    ],
  },
];

// Caffeine ceilings by phase — lower on maintenance/gate weeks (the point of those
// weeks is recovery), higher only where training output has to be defended in a deficit.
export const CAFFEINE_PROTOCOL = [
  { phase: "M0 discovery (Wk 1-4)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 3040 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Cut A (Wk 5-15)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "11-wk cut on a 650 kcal deficit — use sparingly to protect training quality." },
  { phase: "Gate 1 (Wk 16-17)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2855 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Cut B (Wk 18-26)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "9-wk cut on a 575 kcal deficit — use sparingly to protect training quality." },
  { phase: "Gate 2 (Wk 27-29)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2725 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Cut C (Wk 30-35)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "6-wk cut on a 500 kcal deficit — use sparingly to protect training quality." },
  { phase: "Diet break (Wk 36-37)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2675 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Cut D -> 10% (Wk 38-44)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "Deep cut to 10.0% BF on a 425 kcal deficit — caffeine helps defend training output, but protect sleep hard; recovery is fragile this lean." },
  { phase: "Reverse diet (Wk 45-48)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2640 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Build 1 (Wk 49-74)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "Build block (200 kcal/day surplus) — fuel is high, so you need less. Keep the ceiling for the heavy sessions and resist creep." },
  { phase: "Mini-cut 1 (Wk 75-82)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "8-wk cut on a 435 kcal deficit — use sparingly to protect training quality." },
  { phase: "Gate C1 (Wk 83-84)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2800 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Build 2 (Wk 85-108)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "Build block (200 kcal/day surplus) — fuel is high, so you need less. Keep the ceiling for the heavy sessions and resist creep." },
  { phase: "Mini-cut 2 (Wk 109-116)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "8-wk cut on a 435 kcal deficit — use sparingly to protect training quality." },
  { phase: "Gate C2 (Wk 117-118)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2835 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
  { phase: "Build 3 (Wk 119-144)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "Build block (170 kcal/day surplus) — fuel is high, so you need less. Keep the ceiling for the heavy sessions and resist creep." },
  { phase: "Mini-cut 3 (Wk 145-152)", ceiling: "200 mg/day", preWorkout: "100-200 mg", cutoff: "Pre-training only", freeDay: "Non-training days", notes: "8-wk cut on a 435 kcal deficit — use sparingly to protect training quality." },
  { phase: "Gate C3 (Wk 153-154)", ceiling: "150 mg/day", preWorkout: "100-150 mg", cutoff: "AM only", freeDay: "Non-training days", notes: "Maintenance/gate block at 2860 kcal — step caffeine DOWN. This block exists to recover hormones, sleep and training output; don't mask it with stimulants." },
];

// REMOVED: SATURDAY_VOLUME_BY_PHASE.
// This was a hardcoded duplicate of data that already lives in the trainingPhases
// DB table, and it had drifted from it on two axes:
//   - RPE disagreed with the DB rpeTarget in 6 of 18 phases (and the DB value is
//     what actually drives the tracker's load auto-suggest, so the table was
//     showing numbers the app did not use).
//   - Set counts were wrong: it claimed 18 Saturday sets in a cut and 13 in the
//     deep cut; the app computed 17 and 16.
// The Training page now derives both columns live from the phase table and the
// shared set allocator, so there is exactly one source of truth. Per-phase
// guidance text moved to SATURDAY_NOTE_BY_TYPE in pages/Training.tsx.

// Triggers — spec v2.1 rules (adaptive thermogenesis, strength index, FFM budget).
export const TRIGGERS = [
  { name: "Observed TDEE supersedes the model", condition: "after 4 weeks of paired intake+trend data, observed_TDEE replaces the model", action: "Recompute intake off observed TDEE, not the modelled column. The forecast tables are outcomes, never targets.", severity: "yellow" },
  { name: "Strength-index halt", condition: "strength_index < 0.95 for 3 consecutive weeks in a deficit", action: "Stop the deficit. Move to the next maintenance phase early and re-baseline TDEE.", severity: "red" },
  { name: "Pace off target", condition: "7-day rolling rate outside the phase rateLow-rateHigh band for 2 consecutive weeks", action: "delta kcal/day = pace_gap_lb_wk x 500. Hold the change at least 7 days before judging it.", severity: "yellow" },
  { name: "Adaptive thermogenesis at cap", condition: "Modelled AT reaches the 0.12 cap (accrues 0.0055/deficit-week, recovers 0.015/maintenance-week)", action: "No further deficit increases. Take the scheduled maintenance block — recovery is 2.7x faster than accrual.", severity: "yellow" },
  { name: "BF band breach (build)", condition: "Body fat above the 13.0% ceiling during a build phase", action: "End the build early and start the scheduled mini-cut back to the 10.0% floor.", severity: "yellow" },
  { name: "FFM loss budget", condition: "DEXA FFM more than 5 lb below the phase-modelled endFfmLb at any gate", action: "Do not enter the next deficit phase. Audit protein intake, training volume and sleep first.", severity: "red" },
  { name: "Endocrine Stage 1", condition: "Free T <65 pg/mL OR 2 weeks of subjective flags (energy, libido, sleep)", action: "Pause loss, drop the deficit to zero, contact the physician.", severity: "yellow" },
  { name: "Endocrine Stage 2", condition: "Total T <250 ng/dL OR Free T <47 pg/mL", action: "HARD HALT. Stop the deficit immediately and enter the reverse-diet protocol.", severity: "red" },
  { name: "Sleep degraded", condition: "2 consecutive nights under 6 h", action: "Skip cardio, hold the deficit flat that day.", severity: "yellow" },
];

// Weekly-average macro composition per phase.
// kcal   = dayCycling.wk_avg (the phase target the weekly average must equal)
// protein= the day-cycling protein floor (constant across day types within a phase)
// fat/carb = n-weighted mean across that phase's day types (the n values sum to 7)
export const MACROS = [
  { phase: "M0 discovery", kcal: 3040, protein: 170, fat: 80, carb: 410, weekRange: "Wk 1-4", fatPct: 24 },
  { phase: "Cut A", kcal: 2245, protein: 195, fat: 80, carb: 186, weekRange: "Wk 5-15", fatPct: 32 },
  { phase: "Gate 1", kcal: 2855, protein: 165, fat: 75, carb: 380, weekRange: "Wk 16-17", fatPct: 24 },
  { phase: "Cut B", kcal: 2145, protein: 195, fat: 75, carb: 172, weekRange: "Wk 18-26", fatPct: 31 },
  { phase: "Gate 2", kcal: 2725, protein: 165, fat: 70, carb: 359, weekRange: "Wk 27-29", fatPct: 23 },
  { phase: "Cut C", kcal: 2155, protein: 190, fat: 70, carb: 191, weekRange: "Wk 30-35", fatPct: 29 },
  { phase: "Diet break", kcal: 2675, protein: 165, fat: 70, carb: 346, weekRange: "Wk 36-37", fatPct: 24 },
  { phase: "Cut D -> 10%", kcal: 2165, protein: 210, fat: 70, carb: 174, weekRange: "Wk 38-44", fatPct: 29 },
  { phase: "Reverse diet", kcal: 2640, protein: 165, fat: 65, carb: 349, weekRange: "Wk 45-48", fatPct: 22 },
  { phase: "Build 1", kcal: 3100, protein: 170, fat: 70, carb: 448, weekRange: "Wk 49-74", fatPct: 20 },
  { phase: "Mini-cut 1", kcal: 2365, protein: 220, fat: 71, carb: 212, weekRange: "Wk 75-82", fatPct: 27 },
  { phase: "Gate C1", kcal: 2800, protein: 170, fat: 70, carb: 372, weekRange: "Wk 83-84", fatPct: 22 },
  { phase: "Build 2", kcal: 3140, protein: 170, fat: 70, carb: 458, weekRange: "Wk 85-108", fatPct: 20 },
  { phase: "Mini-cut 2", kcal: 2400, protein: 225, fat: 71, carb: 215, weekRange: "Wk 109-116", fatPct: 27 },
  { phase: "Gate C2", kcal: 2835, protein: 175, fat: 70, carb: 376, weekRange: "Wk 117-118", fatPct: 22 },
  { phase: "Build 3", kcal: 3135, protein: 175, fat: 70, carb: 451, weekRange: "Wk 119-144", fatPct: 20 },
  { phase: "Mini-cut 3", kcal: 2425, protein: 225, fat: 76, carb: 210, weekRange: "Wk 145-152", fatPct: 28 },
  { phase: "Gate C3", kcal: 2860, protein: 175, fat: 70, carb: 382, weekRange: "Wk 153-154", fatPct: 22 },
];

export type DayType = {
  id: string;
  phase: string;
  type: "train" | "rest" | "refeed";
  freq: string;
  kcal: number;
  targetKcal: number;
  protein: number;
  targetProtein: number;
  carb: number;
  targetCarb: number;
  fat: number;
  targetFat: number;
};

// Day-cycling table — the ONLY source of daily targets. One row per day type that
// exists in a phase (refeed appears once a phase is in a deficit below 15% BF;
// flat maintenance phases have a single 7x/wk train row).
// These rows are targets only. The app's own meal menus that used to hang off each
// row were retired in Dec 2026 (the coach's 2027 plan is the only meal plan now)
// and are kept in archive/retired-meal-plans/app-meal-plans.json.
export const DAY_TYPES: DayType[] = [
  { id: "m0-train", phase: "M0 discovery", type: "train", freq: "7×/wk", kcal: 3040, targetKcal: 3040, protein: 170, targetProtein: 170, carb: 410, targetCarb: 410, fat: 80, targetFat: 80 },
  { id: "cut-a-train", phase: "Cut A", type: "train", freq: "5×/wk", kcal: 2375, targetKcal: 2375, protein: 195, targetProtein: 195, carb: 220, targetCarb: 220, fat: 80, targetFat: 80 },
  { id: "cut-a-rest", phase: "Cut A", type: "rest", freq: "2×/wk", kcal: 1915, targetKcal: 1915, protein: 195, targetProtein: 195, carb: 105, targetCarb: 105, fat: 80, targetFat: 80 },
  { id: "gate-1-train", phase: "Gate 1", type: "train", freq: "7×/wk", kcal: 2855, targetKcal: 2855, protein: 165, targetProtein: 165, carb: 380, targetCarb: 380, fat: 75, targetFat: 75 },
  { id: "cut-b-train", phase: "Cut B", type: "train", freq: "5×/wk", kcal: 2260, targetKcal: 2260, protein: 195, targetProtein: 195, carb: 200, targetCarb: 200, fat: 75, targetFat: 75 },
  { id: "cut-b-rest", phase: "Cut B", type: "rest", freq: "2×/wk", kcal: 1855, targetKcal: 1855, protein: 195, targetProtein: 195, carb: 100, targetCarb: 100, fat: 75, targetFat: 75 },
  { id: "gate-2-train", phase: "Gate 2", type: "train", freq: "7×/wk", kcal: 2725, targetKcal: 2725, protein: 165, targetProtein: 165, carb: 360, targetCarb: 360, fat: 70, targetFat: 70 },
  { id: "cut-c-train", phase: "Cut C", type: "train", freq: "4×/wk", kcal: 2225, targetKcal: 2225, protein: 190, targetProtein: 190, carb: 210, targetCarb: 210, fat: 70, targetFat: 70 },
  { id: "cut-c-refeed", phase: "Cut C", type: "refeed", freq: "1×/wk", kcal: 2545, targetKcal: 2545, protein: 190, targetProtein: 190, carb: 290, targetCarb: 290, fat: 70, targetFat: 70 },
  { id: "cut-c-rest", phase: "Cut C", type: "rest", freq: "2×/wk", kcal: 1815, targetKcal: 1815, protein: 190, targetProtein: 190, carb: 105, targetCarb: 105, fat: 70, targetFat: 70 },
  { id: "diet-break-train", phase: "Diet break", type: "train", freq: "7×/wk", kcal: 2675, targetKcal: 2675, protein: 165, targetProtein: 165, carb: 345, targetCarb: 345, fat: 70, targetFat: 70 },
  { id: "cut-d-train", phase: "Cut D -> 10%", type: "train", freq: "4×/wk", kcal: 2245, targetKcal: 2245, protein: 210, targetProtein: 210, carb: 195, targetCarb: 195, fat: 70, targetFat: 70 },
  { id: "cut-d-refeed", phase: "Cut D -> 10%", type: "refeed", freq: "1×/wk", kcal: 2565, targetKcal: 2565, protein: 210, targetProtein: 210, carb: 275, targetCarb: 275, fat: 70, targetFat: 70 },
  { id: "cut-d-rest", phase: "Cut D -> 10%", type: "rest", freq: "2×/wk", kcal: 1805, targetKcal: 1805, protein: 210, targetProtein: 210, carb: 85, targetCarb: 85, fat: 70, targetFat: 70 },
  { id: "reverse-train", phase: "Reverse diet", type: "train", freq: "7×/wk", kcal: 2640, targetKcal: 2640, protein: 165, targetProtein: 165, carb: 350, targetCarb: 350, fat: 65, targetFat: 65 },
  { id: "build-1-train", phase: "Build 1", type: "train", freq: "5×/wk", kcal: 3250, targetKcal: 3250, protein: 170, targetProtein: 170, carb: 485, targetCarb: 485, fat: 70, targetFat: 70 },
  { id: "build-1-rest", phase: "Build 1", type: "rest", freq: "2×/wk", kcal: 2725, targetKcal: 2725, protein: 170, targetProtein: 170, carb: 355, targetCarb: 355, fat: 70, targetFat: 70 },
  { id: "minicut-1-train", phase: "Mini-cut 1", type: "train", freq: "4×/wk", kcal: 2445, targetKcal: 2445, protein: 220, targetProtein: 220, carb: 235, targetCarb: 235, fat: 70, targetFat: 70 },
  { id: "minicut-1-refeed", phase: "Mini-cut 1", type: "refeed", freq: "1×/wk", kcal: 2765, targetKcal: 2765, protein: 220, targetProtein: 220, carb: 300, targetCarb: 300, fat: 75, targetFat: 75 },
  { id: "minicut-1-rest", phase: "Mini-cut 1", type: "rest", freq: "2×/wk", kcal: 2005, targetKcal: 2005, protein: 220, targetProtein: 220, carb: 125, targetCarb: 125, fat: 70, targetFat: 70 },
  { id: "gate-c1-train", phase: "Gate C1", type: "train", freq: "7×/wk", kcal: 2800, targetKcal: 2800, protein: 170, targetProtein: 170, carb: 370, targetCarb: 370, fat: 70, targetFat: 70 },
  { id: "build-2-train", phase: "Build 2", type: "train", freq: "5×/wk", kcal: 3290, targetKcal: 3290, protein: 170, targetProtein: 170, carb: 495, targetCarb: 495, fat: 70, targetFat: 70 },
  { id: "build-2-rest", phase: "Build 2", type: "rest", freq: "2×/wk", kcal: 2765, targetKcal: 2765, protein: 170, targetProtein: 170, carb: 365, targetCarb: 365, fat: 70, targetFat: 70 },
  { id: "minicut-2-train", phase: "Mini-cut 2", type: "train", freq: "4×/wk", kcal: 2480, targetKcal: 2480, protein: 225, targetProtein: 225, carb: 240, targetCarb: 240, fat: 70, targetFat: 70 },
  { id: "minicut-2-refeed", phase: "Mini-cut 2", type: "refeed", freq: "1×/wk", kcal: 2800, targetKcal: 2800, protein: 225, targetProtein: 225, carb: 295, targetCarb: 295, fat: 80, targetFat: 80 },
  { id: "minicut-2-rest", phase: "Mini-cut 2", type: "rest", freq: "2×/wk", kcal: 2040, targetKcal: 2040, protein: 225, targetProtein: 225, carb: 130, targetCarb: 130, fat: 70, targetFat: 70 },
  { id: "gate-c2-train", phase: "Gate C2", type: "train", freq: "7×/wk", kcal: 2835, targetKcal: 2835, protein: 175, targetProtein: 175, carb: 375, targetCarb: 375, fat: 70, targetFat: 70 },
  { id: "build-3-train", phase: "Build 3", type: "train", freq: "5×/wk", kcal: 3285, targetKcal: 3285, protein: 175, targetProtein: 175, carb: 490, targetCarb: 490, fat: 70, targetFat: 70 },
  { id: "build-3-rest", phase: "Build 3", type: "rest", freq: "2×/wk", kcal: 2760, targetKcal: 2760, protein: 175, targetProtein: 175, carb: 360, targetCarb: 360, fat: 70, targetFat: 70 },
  { id: "minicut-3-train", phase: "Mini-cut 3", type: "train", freq: "4×/wk", kcal: 2505, targetKcal: 2505, protein: 225, targetProtein: 225, carb: 230, targetCarb: 230, fat: 75, targetFat: 75 },
  { id: "minicut-3-refeed", phase: "Mini-cut 3", type: "refeed", freq: "1×/wk", kcal: 2825, targetKcal: 2825, protein: 225, targetProtein: 225, carb: 300, targetCarb: 300, fat: 80, targetFat: 80 },
  { id: "minicut-3-rest", phase: "Mini-cut 3", type: "rest", freq: "2×/wk", kcal: 2065, targetKcal: 2065, protein: 225, targetProtein: 225, carb: 120, targetCarb: 120, fat: 75, targetFat: 75 },
  { id: "gate-c3-train", phase: "Gate C3", type: "train", freq: "7×/wk", kcal: 2860, targetKcal: 2860, protein: 175, targetProtein: 175, carb: 380, targetCarb: 380, fat: 70, targetFat: 70 },
];

export const APPROVED_FOODS = {
  proteins: ["Chicken thigh (skinless)", "Flank steak", "96/4 lean ground beef", "Top sirloin (interchangeable)", "Whey isolate", "Ratio Protein yogurt"],
  carbs: ["Jasmine rice (cooked)", "Old-fashioned oats (dry)"],
  fats: ["Natural peanut butter (primary fat)", "Refined avocado oil spray (light cooking only)"],
  fruits: ["Blueberries", "Banana", "Pineapple", "Grapefruit"],
  vegetables: ["Raw spinach (2 cups/day)", "Sautéed onions + bell peppers (2 cups cooked/day, ~50/50 mix)"],
  beverages: ["Black coffee", "Sparkling mineral water", "LMNT or DIY electrolytes"],
  forbidden: ["NO eggs · fish · pork", "NO sugar / sweeteners (Ratio yogurt is the only allowed dairy)", "NO alcohol", "NO seed oils"],
};

export const VERSION = "v2.1";
export const PROTOCOL_VERSION = "v3.5";

/** Daily caffeine ceiling (mg) for a phase, read from CAFFEINE_PROTOCOL so the
 *  Dashboard and Daily Log agree with the Caffeine page. */
export function caffeineCeilingMg(phaseName: string | undefined): number | null {
  if (!phaseName) return null;
  const row = CAFFEINE_PROTOCOL.find(r => r.phase.startsWith(`${phaseName} (`));
  const m = row?.ceiling.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}
