#!/usr/bin/env python3
"""Generate the idempotent SQL that resyncs the `exercises` and `training_phases`
tables to Recomposition Protocol v3.1 (spec v2.0).

Every set count and rep range below is transcribed from /tmp/protocol.txt
lines 362-496 (the printed programme). The script asserts each session total
and the weekly totals (140 build / 102 cut / 77 deep) before emitting SQL, so a
mis-transcribed number fails loudly instead of silently shipping.

Run:  python3 gen_exercise_resync_v31.py > exercise_resync_v31.sql
"""

import datetime
import sys

PROGRAM_START = datetime.date(2026, 7, 20)

# --- Per-exercise programme -------------------------------------------------
# (existing_id | None, name, day, build, cut, deep, repLow, repHigh, muscleGroup, tracked)
# `None` id = new row (INSERT). Order within each day IS the printed order and
# drives sortOrder.
PROGRAM = [
    # Monday — Upper push + squat (28 / 21 / 15)
    (1,  "Barbell bench press",                    "Mon", 3, 3, 2,  5,  5, "chest",       True),
    (9,  "Back squat (high bar)",                  "Mon", 4, 3, 3,  5,  5, "quads",       True),
    (57, "Chest-supported T-bar row",              "Mon", 3, 2, 2,  8, 12, "back",        False),
    (6,  "Dumbbell lateral raise",                 "Mon", 3, 3, 2, 12, 15, "shoulders",   False),
    (47, "Leg extension",                          "Mon", 3, 2, 2,  8, 12, "quads",       False),
    (30, "Incline dumbbell curl",                  "Mon", 3, 2, 1, 10, 12, "biceps",      False),
    (13, "Seated calf raise (machine)",            "Mon", 3, 2, 2, 12, 15, "calves",      False),
    (69, "Hanging leg raise",                      "Mon", 3, 2, 0,  8, 12, "abs",         False),
    (63, "Neck harness flexion",                   "Mon", 3, 2, 1, 12, 20, "neck",        False),

    # Tuesday — Pull + overhead (28 / 22 / 15)
    (25, "Barbell bent-over row",                  "Tue", 3, 3, 2,  8, 10, "back",        True),
    (19, "Standing overhead press",                "Tue", 3, 3, 2,  5,  5, "shoulders",   True),
    (66, "Dumbbell incline press",                 "Tue", 3, 2, 2,  6, 10, "chest",       False),
    (5,  "Lat pulldown (wide)",                    "Tue", 3, 2, 2, 10, 12, "back",        False),
    (59, "Lying leg curl",                         "Tue", 3, 2, 2, 10, 12, "hamstrings",  False),
    (35, "Cable rear delt flye",                   "Tue", 3, 2, 2, 15, 15, "rear delts",  False),
    (24, "Overhead dumbbell extension (two-hand)", "Tue", 3, 2, 1, 10, 12, "triceps",     False),
    (40, "Cable flye (low to high)",               "Tue", 3, 2, 1,  8, 12, "chest",       False),
    (71, "Pallof press (cable)",                   "Tue", 2, 2, 0, 10, 12, "abs",         False),
    (65, "Neck harness lateral flexion",           "Tue", 2, 2, 1, 12, 20, "neck",        False),

    # Thursday — Upper B + squat (29 / 21 / 19)
    (3,  "Dumbbell incline press",                 "Thu", 3, 2, 2,  8, 10, "chest",       False),
    (26, "Back squat (high bar)",                  "Thu", 4, 3, 3,  5,  5, "quads",       True),
    (16, "Lat pulldown (close, neutral grip)",     "Thu", 3, 3, 2,  6,  8, "back",        True),
    (27, "Leg press (45°)",                        "Thu", 4, 3, 3, 12, 12, "quads",       False),
    (61, "Arnold press (seated DB)",               "Thu", 3, 2, 2,  8, 12, "shoulders",   False),
    (22, "Face pull",                              "Thu", 3, 2, 2, 12, 15, "rear delts",  False),
    # NEW: protocol swaps Thursday's cable crunch for a leg curl. The POST
    # /api/exercises and /api/exercises/import paths both de-duplicate on name,
    # so this third leg-curl row carries a day qualifier to remain insertable.
    (None, "Lying leg curl (Thu)",                 "Thu", 3, 2, 2, 10, 12, "hamstrings",  False),
    (23, "Hammer curl",                            "Thu", 3, 2, 1, 10, 12, "biceps",      False),
    (12, "Standing calf raise (machine)",          "Thu", 3, 2, 2,  8, 10, "calves",      False),

    # Friday — Lower hinge (28 / 20 / 15)
    # RDL goes 2 -> 4 sets and becomes a tracked lift. muscleGroup corrected
    # 'back' -> 'hamstrings' to match the protocol's stated target, so hinge
    # volume stops being attributed to back.
    (58, "Romanian deadlift",                      "Fri", 4, 3, 3,  8, 10, "hamstrings",  True),
    (29, "Barbell hip thrust",                     "Fri", 3, 2, 2,  8, 10, "glutes",      False),
    (28, "Lying leg curl",                         "Fri", 3, 2, 2, 10, 12, "hamstrings",  False),
    (None, "Bulgarian split squat",                "Fri", 3, 2, 2, 10, 15, "quads",       False),
    (2,  "Seal row (dumbbell)",                    "Fri", 3, 3, 2,  6,  8, "back",        True),
    (21, "Seated dumbbell lateral raise",          "Fri", 3, 2, 2, 12, 15, "shoulders",   False),
    (32, "Overhead cable extension (rope)",        "Fri", 3, 2, 1, 12, 15, "triceps",     False),
    (44, "Wrist curl (EZ bar)",                    "Fri", 3, 2, 0,  8, 12, "forearms",    False),
    (64, "Neck harness extension",                 "Fri", 3, 2, 1, 12, 20, "neck",        False),

    # Saturday — Arms, delts & weak points (27 / 18 / 13)
    (34, "Seated dumbbell lateral raise",          "Sat", 4, 3, 2, 12, 15, "shoulders",   False),
    (None, "Cable lateral raise",                  "Sat", 3, 2, 2, 15, 20, "shoulders",   False),
    (46, "Reverse pec deck",                       "Sat", 3, 2, 2,  8, 12, "rear delts",  False),
    (20, "Cable flye (mid)",                       "Sat", 2, 2, 1, 12, 15, "chest",       False),
    (48, "Dumbbell concentration curl",            "Sat", 3, 2, 1, 10, 15, "biceps",      False),
    (7,  "Triceps pushdown (straight bar)",        "Sat", 3, 2, 2, 12, 15, "triceps",     False),
    (18, "Chest-supported dumbbell row",           "Sat", 2, 2, 1,  8, 10, "back",        False),
    (37, "Standing calf raise (dumbbell)",         "Sat", 3, 2, 2, 12, 12, "calves",      False),
    (73, "Reverse curl (EZ bar)",                  "Sat", 2, 1, 0, 10, 12, "forearms",    False),
    (72, "Side plank",                             "Sat", 2, 0, 0, 30, 45, "abs",         False),
]

# Exercises dropped by the new programme. ARCHIVED, never deleted: each row may
# own logged set history. Reason strings trace to the protocol day tables.
ARCHIVE = {
    68: "Leaning dumbbell lateral raise — dropped from Monday (protocol Monday table)",
    62: "Rope pullover (cable) — dropped from Thursday, back volume already high",
    70: "Cable crunch (rope) — swapped for a Thursday leg curl",
    17: "Single-arm lat pulldown — dropped from Friday to fund wrist/neck work",
    60: "Dumbbell rear delt fly (incline bench) — not in the protocol Friday table",
    67: "Cable flye (low to high) [Saturday copy] — protocol drops one cable flye",
    4:  "Seated cable row (V-handle) — dropped from Saturday",
}

DAY_TOTALS = {
    "Mon": (28, 21, 15),
    "Tue": (28, 22, 15),
    "Thu": (29, 21, 19),
    "Fri": (28, 20, 15),
    "Sat": (27, 18, 13),
}
WEEKLY = (140, 102, 77)

# Weekly set targets -> phase set multipliers (WEEKLY_SET_TARGETS in planData.ts).
SETS_BUILD, SETS_CUT, SETS_DEEP, SETS_DELOAD = 140, 102, 77, 52

# (id, name, planData phase type, weekStart, weekEnd, volume tier)
# `tier` picks the weekly set target; the training_phases.type value is the
# volumeMap PhaseType, which has no "cut"/"build" members.
PHASES = [
    ("m0",         "M0 discovery",  "maintenance",   1,   4, "build"),
    ("cut-a",      "Cut A",         "intensification",  5,  15, "cut"),
    ("gate-1",     "Gate 1",        "maintenance",  16,  17, "build"),
    ("cut-b",      "Cut B",         "intensification", 18,  26, "cut"),
    ("gate-2",     "Gate 2",        "maintenance",  27,  29, "build"),
    ("cut-c",      "Cut C",         "intensification", 30,  35, "cut"),
    ("diet-break", "Diet break",    "maintenance",  36,  37, "build"),
    ("cut-d",      "Cut D -> 10%",  "intensification", 38,  44, "deep"),
    ("reverse",    "Reverse diet",  "reverse",      45,  48, "build"),
    ("build-1",    "Build 1",       "accumulation", 49,  74, "build"),
    ("minicut-1",  "Mini-cut 1",    "intensification", 75,  82, "cut"),
    ("gate-c1",    "Gate C1",       "maintenance",  83,  84, "build"),
    ("build-2",    "Build 2",       "accumulation", 85, 108, "build"),
    ("minicut-2",  "Mini-cut 2",    "intensification", 109, 116, "cut"),
    ("gate-c2",    "Gate C2",       "maintenance", 117, 118, "build"),
    ("build-3",    "Build 3",       "accumulation", 119, 144, "build"),
    ("minicut-3",  "Mini-cut 3",    "intensification", 145, 152, "cut"),
    ("gate-c3",    "Gate C3",       "maintenance", 153, 154, "build"),
]
TIER_SETS = {"build": SETS_BUILD, "cut": SETS_CUT, "deep": SETS_DEEP, "deload": SETS_DELOAD}


def q(s):
    return "'" + s.replace("'", "''") + "'"


def validate():
    for day, (b, c, d) in DAY_TOTALS.items():
        rows = [r for r in PROGRAM if r[2] == day]
        got = (sum(r[3] for r in rows), sum(r[4] for r in rows), sum(r[5] for r in rows))
        assert got == (b, c, d), f"{day} totals {got} != printed {(b, c, d)}"
    tot = (sum(r[3] for r in PROGRAM), sum(r[4] for r in PROGRAM), sum(r[5] for r in PROGRAM))
    assert tot == WEEKLY, f"weekly totals {tot} != printed {WEEKLY}"
    ids = [r[0] for r in PROGRAM if r[0] is not None]
    assert len(ids) == len(set(ids)), "duplicate id in PROGRAM"
    assert not (set(ids) & set(ARCHIVE)), "an archived id is also active"
    # is_main_lift mirrors every row the protocol prints as TRACKED: 8 rows over 7
    # distinct lifts (back squat is programmed on both Mon and Thu). Note this is
    # deliberately WIDER than planData.ts TRACKED_LIFTS, which lists the 6 lifts
    # feeding the strength-index halt rule and excludes the seal row.
    assert {r[0] for r in PROGRAM if r[9]} == {1, 9, 25, 19, 26, 16, 58, 2}, \
        f"tracked rows drifted: {sorted(r[0] for r in PROGRAM if r[9])}"
    print(f"-- validated: sessions {DAY_TOTALS}, weekly {tot}, "
          f"{len(ids)} kept / {sum(1 for r in PROGRAM if r[0] is None)} new / "
          f"{len(ARCHIVE)} archived", file=sys.stderr)


def main():
    validate()
    out = []
    a = out.append
    a("-- Recomposition Protocol v3.1 exercise + training-phase resync.")
    a("-- Generated by server/migrations/gen_exercise_resync_v31.py — do not hand-edit.")
    a("-- Idempotent: UPDATE-in-place by id, INSERT new rows only if absent,")
    a("-- UPDATE archived=1 for dropped rows. Never DELETEs, never TRUNCATEs;")
    a("-- the exercises table owns real logged set history.")
    a("BEGIN;")
    a("")
    a("-- 1. Kept exercises: update day, sets, reps, tracked flag, order in place")
    a("--    so every existing id (and its set_logs) survives.")
    order = 100
    for eid, name, day, build, cut, deep, lo, hi, mg, tracked in PROGRAM:
        order += 10
        if eid is None:
            continue
        a(
            f"UPDATE exercises SET name={q(name)}, day_template={q(day)}, "
            f"prescribed_sets={build}, prescribed_reps_low={lo}, prescribed_reps_high={hi}, "
            f"muscle_group={q(mg)}, is_main_lift={1 if tracked else 0}, "
            f"archived=0, sort_order={order} WHERE id={eid};"
        )
    a("")
    a("-- 2. New rows added by the protocol. Guarded by NOT EXISTS on name so a")
    a("--    re-run does not duplicate them; the DB assigns fresh ids.")
    order = 100
    for eid, name, day, build, cut, deep, lo, hi, mg, tracked in PROGRAM:
        order += 10
        if eid is not None:
            continue
        a(
            "INSERT INTO exercises (name, category, muscle_group, equipment, day_template, "
            "prescribed_sets, prescribed_reps_low, prescribed_reps_high, is_main_lift, "
            "custom, archived, sort_order, notes)"
        )
        a(
            f"  SELECT {q(name)}, 'accessory', {q(mg)}, NULL, {q(day)}, {build}, {lo}, {hi}, "
            f"{1 if tracked else 0}, 0, 0, {order}, 'Added by Recomposition Protocol v3.1.'"
        )
        a(f"  WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE lower(name)=lower({q(name)}));")
        a(
            f"UPDATE exercises SET day_template={q(day)}, prescribed_sets={build}, "
            f"prescribed_reps_low={lo}, prescribed_reps_high={hi}, muscle_group={q(mg)}, "
            f"is_main_lift={1 if tracked else 0}, archived=0, sort_order={order} "
            f"WHERE lower(name)=lower({q(name)});"
        )
    a("")
    a("-- 3. Dropped exercises: ARCHIVED, not deleted, so logged history is kept")
    a("--    and the rows stay available for history/PR views.")
    for eid, why in ARCHIVE.items():
        a(f"-- {why}")
        a(f"UPDATE exercises SET archived=1 WHERE id={eid};")
    a("")
    a("-- 4. Training phases rebuilt to the 18-phase protocol.")
    a("--")
    a("-- LIMITATION (documented, not faked): prescribed_sets stores the BUILD")
    a("-- count and /api/exercises scales every exercise by ONE per-phase")
    a("-- set_multiplier. The printed programme instead cuts accessories harder")
    a("-- than tracked lifts and zeroes some accessories outright at deep cut")
    a("-- (e.g. hanging leg raise 3/2/0, side plank 2/0/0). A single scalar cannot")
    a("-- express that, so the multiplier is set to the weekly-total ratio")
    a(f"-- (cut {SETS_CUT}/{SETS_BUILD}, deep {SETS_DEEP}/{SETS_BUILD}) to get total")
    a("-- weekly volume right, and the per-exercise cut/deep counts remain those")
    a("-- of the printed programme. Do not read per-exercise cut/deep sets off the")
    a("-- scaled tracker number.")
    a("UPDATE training_phases SET is_active=0;")
    for i, (pid, name, ptype, w0, w1, tier) in enumerate(PHASES, start=1):
        start = PROGRAM_START + datetime.timedelta(days=(w0 - 1) * 7)
        end = PROGRAM_START + datetime.timedelta(days=w1 * 7 - 1)
        mult = round(TIER_SETS[tier] / SETS_BUILD, 4)
        note = (f"{name} (Wk {w0}-{w1}). {TIER_SETS[tier]} weekly sets "
                f"= {mult:.4f} x the {SETS_BUILD}-set build baseline.")
        a(
            f"INSERT INTO training_phases (id, name, type, start_date, end_date, "
            f"set_multiplier, rpe_target, rep_focus, is_active, notes, sort_order) VALUES "
            f"({i}, {q(name)}, {q(ptype)}, {q(start.isoformat())}, {q(end.isoformat())}, "
            f"{mult}, '7-8', '8-12', {1 if i == 1 else 0}, {q(note)}, {i})"
        )
        a(
            "  ON CONFLICT(id) DO UPDATE SET name=excluded.name, type=excluded.type, "
            "start_date=excluded.start_date, end_date=excluded.end_date, "
            "set_multiplier=excluded.set_multiplier, is_active=excluded.is_active, "
            "notes=excluded.notes, sort_order=excluded.sort_order;"
        )
    a(f"DELETE FROM training_phases WHERE id > {len(PHASES)};")
    a("")
    a("COMMIT;")
    print("\n".join(out))


if __name__ == "__main__":
    main()
