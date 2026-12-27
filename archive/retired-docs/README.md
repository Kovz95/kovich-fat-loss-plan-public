# Retired documents

## cut_plan_complete.pdf — retired 2026-08-19

The PDF itself (`cut_plan_complete_RETIRED_2026-08-19.pdf`, 28 pages) is not included in this public copy.
This note is kept for reference only. **Do not treat the retired plan as authoritative.**

It described a different program generation than the one now running:

| | Retired PDF | Live app |
|---|---|---|
| Structure | Cut 1-4 + Break 1-3 (7 phases) | 18 phases (M0, Cut A-D, gates, Reverse diet, Builds 1-3, Mini-cuts 1-3) |
| Horizon | 52 weeks | 156 weeks |
| Objective | Fat loss only, -39 lb to 173.7 lb | Cut-then-build recomposition to 190 lb @ 10% BF, FFM 171.0, raw FFMI 21.95 |
| Baseline | 212.7 lb, 23.7% BF, FFM 162.3, age 30 | 205.0 lb, 24.0% BF, FFM 155.8, age 31 |
| Chef content | Keyed to Cut 1-4 | 33 day-types |

Every uploaded copy was byte-identical, so it was never regenerated after
2026-05-27. Its phase names no longer resolve against the live database, so it
could not be incrementally corrected -- only rebuilt, and the live app plus the
current protocol document already cover that ground.

## Source-of-truth hierarchy (current)

1. **Live database** on Vultr (`/opt/cut-plan-app/data.db`) -- exercises,
   training phases, set logs, daily logs. Nothing about them is hardcoded.
2. **`client/src/lib/planData.ts`** -- plan constants, day-types, meal plans.
3. **`complete-protocol-v3.5.pdf`** -- the protocol spec that
   `dailyTarget.ts` and `protocolTables.ts` are transcribed from. Still
   CURRENT: 18 phases, 205.0 lb / 24.0% BF / 155.8 FFM, 156-week horizon,
   goal 190/10% with FFM 171.0 and raw FFMI 21.95, dated 27 July 2026. All of
   these agree with the app.

`cut_plan_complete.pdf` is no longer part of the local + GitHub + PDF parity
rule. The parity rule now covers the live DB, the repo, and
`complete-protocol-v3.5.pdf`.

## Open discrepancy (unresolved, documented deliberately)

`BASELINE` in planData.ts and the v3.5 protocol both state 205.0 lb at 24.0% BF,
giving FFM 155.8. The 05/26/2026 DEXA measured 212.7 lb, 23.7% BF, lean tissue
154.9 lb + BMC 7.4 lb = **FFM 162.3 lb**.

Those are at different bodyweights, so they are not directly comparable, but the
implied path between them is not physiologically plausible: it assigns 6.5 lb of
the 7.7 lb drop (84%) to lean mass and only 1.2 lb to fat. On a normal ~85% fat
partition, 205.0 lb should correspond to roughly 43.9 lb fat and 161.1 lb FFM,
i.e. about 21.4% BF rather than 24.0%.

If correct, the goal is materially closer than the app states: +9.9 lb FFM to
reach FFM 171.0, not +15.2 lb. Not changed here, because `BASELINE` feeds every
projection, FFMI target and forecast scenario in the app and the correction
should be made deliberately with those downstream effects reviewed.
