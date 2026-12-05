import { spanOnDay, wallClock } from "../../shared/week";
import { clockLabel } from "./eventTime";

export type MonthChip = {
  key: string;
  title: string;
  time: string | null;
  taskId: string | null;
  eventId: string | null;
  startsAt: string | null;
  blockId: string | null;
  done: boolean;
  priority: 1 | 2 | 3 | 4 | null;
};

type Status = "todo" | "queued" | "in_progress" | "waiting" | "done" | "archived" | "series";
type Timed = { id: string; title: string; starts_at: string; ends_at: string };
type Priority = 1 | 2 | 3 | 4 | null;
type Block = Timed & { task_id: string; status: Status; priority?: Priority };
type Dated = { id: string; title: string; due_at: string | null; deadline: string | null; status: Status; priority?: Priority };

export function monthChips(
  day: string,
  events: readonly Timed[],
  blocks: readonly Block[],
  tasks: readonly Dated[],
  timeZone: string,
): MonthChip[] {
  const rows: { key: string; minutes: number | null; title: string; time: string | null; taskId: string | null; eventId: string | null; startsAt: string | null; blockId: string | null; done: boolean; priority: Priority | null }[] = [];
  const shown = new Set<string>();
  for (const event of events) {
    const start = wallClock(event.starts_at, timeZone);
    const span = spanOnDay(start, wallClock(event.ends_at, timeZone), day);
    if (!span) continue;
    rows.push({ key: `event:${event.id}:${event.starts_at}`, minutes: span.start, title: event.title, time: start.date === day ? clockLabel(span.start) : null, taskId: null, eventId: event.id, startsAt: event.starts_at, blockId: null, done: false, priority: null });
  }
  for (const block of blocks) {
    const start = wallClock(block.starts_at, timeZone);
    const span = spanOnDay(start, wallClock(block.ends_at, timeZone), day);
    if (!span) continue;
    shown.add(block.task_id);
    rows.push({ key: `block:${block.id}`, minutes: span.start, title: block.title, time: start.date === day ? clockLabel(span.start) : null, taskId: block.task_id, eventId: null, startsAt: block.starts_at, blockId: block.id, done: block.status === "done" || block.status === "archived", priority: block.priority ?? 3 });
  }
  for (const task of tasks) {
    if (shown.has(task.id)) continue;
    if (task.deadline?.slice(0, 10) !== day) continue;
    rows.push({ key: `task:${task.id}`, minutes: null, title: task.title, time: null, taskId: task.id, eventId: null, startsAt: null, blockId: null, done: task.status === "done" || task.status === "archived", priority: task.priority ?? 3 });
  }
  rows.sort((left, right) => {
    if (left.minutes === null && right.minutes === null) return left.title.localeCompare(right.title, "ru");
    if (left.minutes === null) return 1;
    if (right.minutes === null) return -1;
    if (left.minutes !== right.minutes) return left.minutes - right.minutes;
    return left.title.localeCompare(right.title, "ru");
  });
  return rows.map(({ key, title, time, taskId, eventId, startsAt, blockId, done, priority }) => ({ key, title, time, taskId, eventId, startsAt, blockId, done, priority }));
}

export function allDayChips(day: string, tasks: readonly Dated[], timeZone: string): MonthChip[] {
  return monthChips(day, [], [], tasks, timeZone);
}

export function visibleChipCount(bodyHeight: number, chip: number, gap: number, more: number, total: number): number {
  if (total <= 0 || bodyHeight <= 0 || chip <= 0) return 0;
  const stack = (count: number) => count * chip + Math.max(0, count - 1) * gap;
  if (stack(total) <= bodyHeight + 0.5) return total;
  const room = bodyHeight - more - gap;
  if (room < chip) return 0;
  return Math.min(total - 1, Math.max(0, Math.floor((room + gap) / (chip + gap))));
}
