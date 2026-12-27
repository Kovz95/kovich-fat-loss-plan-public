import { useQuery } from "@tanstack/react-query";
import type { Settings } from "@shared/schema";
import { PROGRAM_START } from "@/lib/planData";

/** The program start date from settings (falls back to the plan default while loading). */
export function useProgramStart(): string {
  const { data } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  return data?.programStartDate ?? PROGRAM_START;
}

/** "Jun 2027" from "YYYY-MM-DD". */
export function fmtMonth(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

/** "7 Dec 2026" from "YYYY-MM-DD". */
export function fmtDay(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
