// Which training phase is live today.
//
// The calendar decides. A phase picked by hand ("Switch phase") wins only until
// the next scheduled phase begins, so it can never go stale.

import { PHASE_SCHEDULE } from "./phaseSchedule";

type DatedPhase = { id: number; startDate: string; endDate: string };
/** `until` is the first day the manual choice no longer applies. */
export type PhaseOverride = { phaseId: number; until: string };

const NO_END = "9999-12-31";

/** The phase the dates call for: before the plan starts, the first; in a gap or after the end, the latest to have begun. */
export function scheduledPhase<T extends DatedPhase>(phases: T[], today: string): T | undefined {
  const sorted = [...phases].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return sorted.find(p => p.startDate <= today && today <= p.endDate)
    ?? sorted.filter(p => p.startDate <= today).pop()
    ?? sorted[0];
}

/** Day the next scheduled phase begins, which is when a manual choice made today lapses. */
export function overrideUntil(phases: DatedPhase[], today: string): string {
  return phases.map(p => p.startDate).filter(d => d > today).sort()[0] ?? NO_END;
}

export function resolvePhase<T extends DatedPhase>(phases: T[], today: string, override: PhaseOverride | null) {
  const scheduled = scheduledPhase(phases, today);
  const picked = override && today < override.until ? phases.find(p => p.id === override.phaseId) : undefined;
  const manual = !!picked && picked.id !== scheduled?.id;
  return {
    active: manual ? picked : scheduled,
    scheduled,
    manualUntil: manual && override!.until !== NO_END ? override!.until : null,
    manual,
  };
}

/** Is this diet phase eaten at a deficit? Adding load is on hold in these. */
export function isDeficitPhase(name: string | null | undefined): boolean {
  return PHASE_SCHEDULE.some(p => p.name === name && p.deficit === true);
}
