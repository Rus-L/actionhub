import { addDays } from "../../shared/week";

const STEP = 15;
const DAY = 24 * 60;

export type Clock = { date: string; minutes: number };

export function pointerMinutes(offsetY: number, hourHeight: number): number {
  if (!Number.isFinite(offsetY) || hourHeight <= 0) return 0;
  const raw = (offsetY / hourHeight) * 60;
  return Math.max(0, Math.min(DAY, raw));
}

export function resizeInstant(
  edge: "start" | "end",
  day: string,
  pointer: number,
  start: Clock,
  end: Clock,
): Clock {
  const origin = start.date;
  const startAbs = start.minutes;
  const endAbs = daysBetween(origin, end.date) * DAY + end.minutes;
  const pointerAbs = daysBetween(origin, day) * DAY + Math.max(0, Math.min(DAY, pointer));
  if (edge === "start") {
    const latest = Math.floor((endAbs - STEP) / STEP) * STEP;
    const snapped = Math.floor(pointerAbs / STEP) * STEP;
    const abs = Math.max(0, Math.min(latest, snapped));
    if (abs > endAbs - STEP) return start;
    return fromAbs(origin, abs);
  }
  const earliest = Math.ceil((startAbs + STEP) / STEP) * STEP;
  const snapped = Math.ceil(pointerAbs / STEP) * STEP;
  const dayEnd = daysBetween(origin, day) * DAY + DAY;
  const abs = Math.max(earliest, Math.min(dayEnd, snapped));
  if (abs < startAbs + STEP || abs > dayEnd) return end;
  return fromAbs(origin, abs);
}

export function showsStartEdge(day: string, start: Clock): boolean {
  return start.date === day;
}

export function showsEndEdge(day: string, end: Clock): boolean {
  return end.date === day || (end.date === addDays(day, 1) && end.minutes === 0);
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

function fromAbs(origin: string, abs: number): Clock {
  const days = Math.floor(abs / DAY);
  return { date: addDays(origin, days), minutes: abs - days * DAY };
}
