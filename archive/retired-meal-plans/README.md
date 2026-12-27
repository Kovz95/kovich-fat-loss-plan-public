# Retired meal plans

Retired 2026-12-27. The coach's 2027 meal plan (`client/src/lib/coachPlan2027.ts`,
page `/coach-meals-2027`) is now the app's only meal plan. Kept for reference only;
nothing here is built, type-checked or tested.

| File | What it was |
|---|---|
| `app-meal-plans.json` | The app's own menus: 33 day types across the 18 phases, 165 meals, exactly as they sat on `DAY_TYPES[].meals` in `client/src/lib/planData.ts`. Each row also carries that day type's targets, which are still live in `planData.ts`. |
| `Meals.tsx` | The Meal Plans page (`/meals`) that showed those menus. |
| `CoachMeals.tsx` | The Coach Meal Plan page (`/coach-meals`): the coach's older Cut 5 plan, rescaled to each phase's targets. |
| `coachPlan.ts` | The Cut 5 templates and the scaling maths behind that page. |
| `test-coach-plan.ts` | Its guard script, formerly part of `npm test`. |

What stayed in the app:

- The day-type **targets** (kcal, protein, carbs, fat per train / rest / refeed day in
  every phase) are still `DAY_TYPES` in `planData.ts`. They drive the Daily Log's
  "Fill from plan" fallback and the comparison line on the 2027 meal plan, and are now
  shown as a table on the Macros & Diet page.
- The "Day-type rotation" notes moved from the Meal Plans page to Macros & Diet.
- `/meals` and `/coach-meals` redirect to `/coach-meals-2027`.

Not carried over: the "Protein interchange" note (it described swapping proteins inside
the app's own menus) and the "Weekly shopping lists" card (a placeholder that said the
lists were blank until new menus were written).
