import type { TaskStatus } from "../../api/work";
import { wallClock } from "../../shared/week";
import { clockLabel } from "../calendar/eventTime";
import { dayLabel } from "../work/controls";
import { parseRepeat } from "./repeat";

export type SeriesTask = {
  id: string;
  status: TaskStatus | string;
  parent_id?: string | null;
  block_start?: string | null;
  rrule?: string | null;
};

const CLOSED = new Set(["done", "archived"]);

export function seriesIds<T extends { id: string; status: string }>(tasks: readonly T[]): Set<string> {
  return new Set(tasks.filter((task) => task.status === "series").map((task) => task.id));
}

export function isSeriesChild<T extends SeriesTask>(task: T, ids: ReadonlySet<string>): boolean {
  return Boolean(task.parent_id && ids.has(task.parent_id));
}

export function seriesNest<T extends SeriesTask>(
  tasks: readonly T[],
  seriesId: string,
  limit = 3,
): { current: T | null; recent: T[]; hidden: number } {
  const kids = tasks.filter((task) => task.parent_id === seriesId);
  const byStart = (task: T) => task.block_start ?? "";
  const open = kids
    .filter((task) => !CLOSED.has(task.status))
    .sort((left, right) => byStart(left).localeCompare(byStart(right)) || left.id.localeCompare(right.id));
  const done = kids
    .filter((task) => CLOSED.has(task.status))
    .sort((left, right) => byStart(right).localeCompare(byStart(left)) || right.id.localeCompare(left.id));
  return {
    current: open[0] ?? null,
    recent: done.slice(0, limit),
    hidden: Math.max(0, done.length - limit),
  };
}

export function seriesHistory<T extends SeriesTask>(tasks: readonly T[], seriesId: string): T[] {
  const nest = seriesNest(tasks, seriesId, tasks.length);
  return nest.current ? [nest.current, ...nest.recent] : nest.recent;
}

export function blockDay(blockStart: string | null | undefined, timeZone: string): string {
  if (!blockStart) return "";
  return wallClock(blockStart, timeZone).date;
}

export function daysUntil(day: string, today: string): number {
  const start = Date.parse(`${today}T00:00:00Z`);
  const end = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

export function seriesLeadDays(rrule: string | null | undefined): number {
  const freq = parseRepeat(rrule ?? null).freq;
  if (freq === "YEARLY") return 15;
  if (freq === "MONTHLY") return 3;
  return 0;
}

export function occurrenceWaits<T extends SeriesTask>(
  task: T,
  tasks: readonly T[],
  today: string,
  timeZone: string,
  lead?: number,
): boolean {
  if (task.status !== "todo" || !isSeriesChild(task, seriesIds(tasks))) return false;
  const day = blockDay(task.block_start, timeZone);
  if (day.length !== 10) return false;
  const window = lead ?? seriesLeadDays(tasks.find((item) => item.id === task.parent_id)?.rrule);
  return daysUntil(day, today) > window;
}

export function listSplit<T extends SeriesTask>(
  tasks: readonly T[],
  today: string,
  timeZone: string,
): { work: T[]; series: T[] } {
  const ids = seriesIds(tasks);
  return {
    work: tasks.filter((task) => {
      if (task.status === "series") return false;
      if (!isSeriesChild(task, ids)) return true;
      return !CLOSED.has(task.status) && !occurrenceWaits(task, tasks, today, timeZone);
    }),
    series: tasks.filter((task) => task.status === "series"),
  };
}

export function boardTasks<T extends SeriesTask>(tasks: readonly T[], today: string, timeZone: string): T[] {
  return listSplit(tasks, today, timeZone).work;
}

export function seriesNextDate<T extends SeriesTask>(tasks: readonly T[], seriesId: string, timeZone: string): string {
  const start = seriesNest(tasks, seriesId, 0).current?.block_start;
  if (!start) return "";
  return dayLabel(wallClock(start, timeZone).date);
}

export function occurrenceWhen(blockStart: string | null | undefined, timeZone: string): string {
  if (!blockStart) return "Без времени";
  const clock = wallClock(blockStart, timeZone);
  return `${dayLabel(clock.date)}, ${clockLabel(clock.minutes)}`;
}
