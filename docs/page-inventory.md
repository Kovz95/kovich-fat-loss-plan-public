# Page inventory

Every card and table on every page, captured from the running app on 2026-12-27 against sample data.
This is the checklist for the page consolidation: a later change that merges or removes a table should
be able to point at the row here that still carries the same information.

Cards that only appear when there is data (for example a logged DEXA scan) may be missing. Cards whose
title depends on the current phase show the phase the sample data was in.

## How the 20 pages became 9

| Page | Tabs (route) |
|---|---|
| Dashboard | Dashboard (`/`) |
| Daily Log | Daily Log (`/daily-log`) |
| Weekly Review | Weekly Review (`/weekly-review`) |
| Phases & DEXA | Phase Tracker (`/phase-tracker`); Empirical Plan (`/empirical`); DEXA (`/dexa`) |
| Training | Workout Tracker (`/workout-tracker`); Weekly Volume (`/volume`); Training Program (`/training`) |
| Connections | Connections (`/connections`) |
| The Plan | Overview (`/plan`); Full Tables (`/tables`); Build Cycles (`/loops`) |
| Nutrition | Meal Plan (`/coach-meals-2027`); Macros & Diet (`/macros`) |
| Rules & Recovery | Triggers & Rules (`/triggers`); Hormonal Protection (`/hormones`); Caffeine Protocol (`/caffeine`) |

Removed: `/meals` (the app's own menus) and `/coach-meals` (the Cut 5 coach plan). Both redirect to
`/coach-meals-2027`. See `archive/retired-meal-plans/README.md`.

## Repeated tables merged (27 December 2026)

The lists further down describe the pages before this change. Where each removed table went:

| Removed | Now in |
|---|---|
| Phase Tracker: All phases (18 rows, with status) | The Plan > Phase Table |
| Overview: Phase architecture (18 rows) | The Plan > Phase Table |
| Overview: Full timeline (18 rows) | The Plan > Phase Table (cycle headings, age, start and end figures) |
| Overview: Arc 2, the three build cycles (9 rows and notes) | Phase Table for figures; Overview > Phase narratives for the notes; Build Cycles for the lab gate and closing advice |
| Build Cycles: three tables (9 rows) | Phase Table for figures; dates and end FFM / FFMI are also in each part's note |
| Full Tables: phase deficits (11 rows) | Phase Table > Calories, in kcal and percent |
| Full Tables: v1 and v2 outcome forecasts (18 rows each) | Phase Table, with the forecast switch |
| Training Program: Saturday volume by phase (18 rows) | Training Program > Sets per day by phase (Sat and RPE columns); the notes once per kind of phase below it |
| Weekly Volume: Sets per day | The day headings of Volume by day & muscle; every phase in Training Program |

Kept, because they answer a different question: the Empirical Plan table (your observed burn), Macros by
phase (fat and carbs), DEXA milestones, and the caffeine table. `script/test-phase-table.ts` checks the
phase table against the plan's figures.

## Dashboard

Route `/`

Heading: Dashboard

Cards:

- (no title) WEEK 30 Cut C
- (no title) TREND WEIGHT 198.2 lb · −1.20 lb/wk (14 d)
- (no title) TARGET END 190 10% BF
- (no title) LOGGED DAYS 66 entries
- Weight trajectory
- Protocol checks Rules →
- Today
- Latest weekly review
- (no title) Three-Year Recomposition Protocol — goal 190 lb @ 10% BF (FF

## Daily Log

Route `/daily-log`

Heading: Daily log

Cards:

- Entry Date
- Log calendar December 2026

## Weekly Review

Route `/weekly-review`

Heading: Weekly review

Cards:

- Week selector Week Week 30 (now)
- Volume by muscle group · week 30 0 hard sets this week
- All reviews

## Phases & DEXA

### Phase Tracker (`/phase-tracker`)

Heading: Where you are in the protocol

Cards:

- (no title) CURRENT WEEK 30 / 154 Dec 21 – Dec 27
- (no title) PHASE Cut C Week 1 of 6
- (no title) DAYS INTO PHASE 6 35 days remaining
- (no title) PROGRAM PROGRESS 19% 209 / 1078 days
- Phase progress — Cut C
- (no title) PLANNED WEIGHT NOW 177.6 lb From 205 lb baseline
- (no title) ACTUAL WEIGHT 198.2 lb Trend weight (smoothed)
- (no title) VS. PLAN +20.6 lb Behind pace
- All phases
- (no title) Next phase transition Diet break Feb 1, 2027 · in 36 days 5-
- (no title) Next DEXA checkpoint End Cut C Wk 35 · Jan 31, 2027 · in 35 
- 154-week map

Tables:

- PHASE | WEEKS | DATES | KCAL | PACE | PROJECTED END WEIGHT | PROJECTED BF% | PROJ. FFMI | STATUS (18 rows)

### Empirical Plan (`/empirical`)

Heading: Empirical plan

Cards:

- (no title) Current phase — Cut C (Wk 30–35) TDEE in use 2,726 kcal obse
- All 18 phases — empirical intake & guardrail
- How the guardrail decides

Tables:

- Phase | Modelled TDEE | Observed TDEE | Deficit | Target rate | Band (lb/wk) | Actual rate | Intake | Status (18 rows)

### DEXA (`/dexa`)

Heading: DEXA & phase transitions

Cards:

- Predicted milestones (v2.1 — v1 realistic forecast)
- Actual vs predicted
- Log new DEXA
- Actual DEXA history

Tables:

- Wk | Milestone | Date | Weight | BF% | FFM | FFMI | Retention (29 rows)
- Wk | Milestone | Date | Wt | BF% | FFM | Ret% | FFM vs plan | Notes | Actions (1 rows)

## Training

### Workout Tracker (`/workout-tracker`)

Heading: Workout tracker

Cards:

- (no title) INTENSIFICATION B3 — Block 3 Week 4 of 8 Switch phase Nov 30
- Start a session
- Plate calculator
- Export data
- Workout templates (0)
- Progression
- Exercise library 500+ exercises
- Sessions (0)

### Weekly Volume (`/volume`)

Heading: Weekly volume

Cards:

- (no title) INTENSIFICATION B3 — Block 3 Week 4 of 8 Switch phase Nov 30
- (no title) EXERCISES 47
- (no title) TOTAL SETS / WK 105 baseline 140
- (no title) IN PEAK ZONE 10
- (no title) BELOW MV / MEV 7
- Sets by muscle group
- Sets per day
- Volume by day & muscle
- Methodology

Tables:

-  | MUSCLE | DIRECT | INDIRECT | TOTAL | MV | MEV | MAV | VOLUME | STATUS (17 rows)

### Training Program (`/training`)

Heading: Training program

Cards:

- (no title) INTENSIFICATION B3 — Block 3 Week 4 of 8 Switch phase Nov 30
- Sets per day by training block
- Weekly split
- Saturday volume by phase
- Progression rules

Tables:

- DAY | B1 — BLOCK 1 100% · RPE 7-8 | M1 — MAINTENANCE 1 85% · RPE 7-8 | B2 — BLOCK 2 100% · RPE 7-8 | M2 — MAINTENANCE 2 85% · RPE 7-8 | B3 — BLOCK 3 75% · RPE 8-9 | REVERSE DIET 110% · RPE 7-8 (7 rows)
- PHASE | SETS | RPE | NOTES (6 rows)

## Connections

Route `/connections`

Heading: Connections

Cards:

- Data sources
- Withings Not connected
- WHOOP Not connected
- Oura Not connected
- Received in the last 7 days

## The Plan

### Overview (`/plan`)

Heading: Three-Year Recomposition Protocol — 18 phases, 156 weeks, 2 arcs

Cards:

- Executive summary
- Baseline & target
- Forecast brackets — v1 realistic (default) vs v2 novice-favourable
- Phase architecture — all 18 phases
- Phase narratives
- Arc 2: the three build cycles (Wk 49–154)
- Full timeline — cut arc to 10%, then three build cycles
- (no title) Macros & diet
- (no title) Meal plan
- (no title) Training program
- (no title) Caffeine protocol

Tables:

- Bracket | Net ΔFFM | Cut bottom @ 10% | Post-reverse | Horizon endpoint | End FFMI (raw / adj.) (2 rows)
- Phase | Type | Weeks | Day mix | TDEE | kcal/d | Deficit | Pace lb/wk | Protein | End wt | End BF% | End FFMI (raw / adj.) (18 rows)
- Phase | Weeks | kcal/d | Pace lb/wk | Protein | End wt | End BF% | End FFM | End FFMI (raw / adj.) (9 rows)
- Arc / cycle | Phase | Wks | Dates | Age | Weight | BF% | End FFM | End FFMI raw / adj | kcal/d | Protein | Pace/wk (18 rows)

### Full Tables (`/tables`)

Heading: Full protocol tables

Cards:

- §3.1 — Phase deficits
- §5 — Component-model TDEE
- Outcome forecasts — full 18-phase tables

Tables:

- Phase | Type | Deficit (kcal/day) (11 rows)
-  |  |  |  |  |  (9 rows)
- # | Phase | Type | Weeks | Wk range | Start lb | End lb | Deficit | TDEE | Intake | AT % | Rate lb/wk | End BF% | End FFM | FFMI (18 rows)

### Build Cycles (`/loops`)

Heading: The 3 build cycles that follow the cut arc

Cards:

- How to read this
- Cycle 1
- Cycle 2
- Cycle 3
- (no title) Reality check. These calorie numbers are modelled starting p

Tables:

- Phase | Wks | Dates | Weight | BF% | End FFM | FFMI raw / adj | kcal/d | Protein | Pace/wk (3 rows)
- Phase | Wks | Dates | Weight | BF% | End FFM | FFMI raw / adj | kcal/d | Protein | Pace/wk (3 rows)
- Phase | Wks | Dates | Weight | BF% | End FFM | FFMI raw / adj | kcal/d | Protein | Pace/wk (3 rows)

## Nutrition

### Meal Plan (`/coach-meals-2027`)

Heading: Coach meal plan 2027

Cards:

- Training day (Day 1 to Day 6)
- Rest day
- Food lists
- About the estimates

Tables:

- Meal | Protein | Carbs | Vegetables | Fats | P · C · F (6 rows)
- Meal | Protein | Carbs | Vegetables | Fats | P · C · F (5 rows)

### Macros & Diet (`/macros`)

Heading: Macros & diet

Cards:

- Macros by phase (weekly average)
- Targets by day type
- Day-type rotation
- ~~Approved foods~~ (removed: listed foods by type, the meal plan already names them)
- ~~Off-limits~~ (removed: it contradicted the meal plan)
- Refeed, rest-day and maintenance rules

Tables:

- Phase | Weeks | Intake | TDEE | Protein | Fat | Fat % | Carbs (18 rows)
- Phase | Day type | Days | kcal | Protein | Carbs | Fat | Fat % (33 rows)

## Rules & Recovery

### Triggers & Rules (`/triggers`)

Heading: Triggers & adjustment rules

Cards:

- Active triggers
- Adjustment philosophy

### Hormonal Protection (`/hormones`)

Heading: Hormonal protection

Cards:

- Non-negotiable floors
- Bloodwork cadence
- Recovery essentials

Tables:

- Variable | Floor | Why (6 rows)

### Caffeine Protocol (`/caffeine`)

Heading: Caffeine protocol

Cards:

- (no title) Critical rule Skip caffeine entirely on DEXA mornings (Wk 0,
- By phase
- Phase notes
- Wearable cross-check

Tables:

- Phase | Daily ceiling | Pre-workout | Cutoff | Free days (18 rows)
- Signal | Threshold | Action (5 rows)

## Retired pages (as they were before removal)

### Meal Plans (`/meals`)

- Cut C · Train day
- Cut C · Refeed day
- Cut C · Rest day
- Day-type rotation
- Protein interchange
- table: Meal | Food | P | C | F (5 rows)
- table: Meal | Food | P | C | F (5 rows)
- table: Meal | Food | P | C | F (5 rows)

### Coach Meal Plan (Cut 5) (`/coach-meals`)

- Cut C · Train day
- Cut C · Refeed day
- Cut C · Rest day
- Swaps and servings
- table: Meal | Protein | Carbs | Vegetables | Fats | P · C · F (5 rows)
- table: Meal | Protein | Carbs | Vegetables | Fats | P · C · F (5 rows)
- table: Meal | Protein | Carbs | Vegetables | Fats | P · C · F (5 rows)
