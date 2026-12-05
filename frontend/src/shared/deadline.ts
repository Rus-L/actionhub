import { addDays } from "./week";

export const DEADLINE_PAST = "#C62828";
export const DEADLINE_TODAY = "#E07A3D";
export const DEADLINE_SOON = { light: "#A67C00", dark: "#F5C518" } as const;

export type DeadlineHeat = "past" | "today" | "soon";

export function deadlineHeat(day: string, today: string): DeadlineHeat | null {
  const date = day.slice(0, 10);
  if (date.length !== 10 || today.length !== 10) return null;
  if (date < today) return "past";
  if (date === today) return "today";
  if (date <= addDays(today, 7)) return "soon";
  return null;
}

export function deadlineColor(heat: DeadlineHeat, darkTheme: boolean): string {
  if (heat === "past") return DEADLINE_PAST;
  if (heat === "today") return DEADLINE_TODAY;
  return darkTheme ? DEADLINE_SOON.dark : DEADLINE_SOON.light;
}
