import type { CalendarEvent, Task, TaskBlock } from "../../api/work";
import { addDays, spanOnDay, wallClock } from "../../shared/week";
import { clockLabel } from "./eventTime";

export type AgendaRow = {
  key: string;
  time: string | null;
  end: string | null;
  title: string;
  detail: string;
  taskId: string | null;
  blockId: string | null;
  done: boolean;
  event: CalendarEvent | null;
  priority: 1 | 2 | 3 | 4 | null;
};

export function agendaSpan(anchor: string): string[] {
  return Array.from({ length: 30 }, (_, index) => addDays(anchor, index));
}

export function agendaForDays(
  days: readonly string[],
  events: readonly CalendarEvent[],
  blocks: readonly TaskBlock[],
  tasks: readonly Task[],
  timeZone: string,
): { day: string; rows: AgendaRow[] }[] {
  return days.map((day) => ({ day, rows: rowsOnDay(day, events, blocks, tasks, timeZone) }));
}

export function oneLine(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function rowsOnDay(
  day: string,
  events: readonly CalendarEvent[],
  blocks: readonly TaskBlock[],
  tasks: readonly Task[],
  timeZone: string,
): AgendaRow[] {
  const rows: (AgendaRow & { minutes: number | null })[] = [];
  const shown = new Set<string>();
  for (const event of events) {
    const start = wallClock(event.starts_at, timeZone);
    const end = wallClock(event.ends_at, timeZone);
    const span = spanOnDay(start, end, day);
    if (!span) continue;
    rows.push({
      key: `event:${event.id}:${event.starts_at}`,
      minutes: span.start,
      time: start.date === day ? clockLabel(span.start) : null,
      end: clockLabel(end.minutes),
      title: event.title,
      detail: oneLine(event.description),
      taskId: null,
      blockId: null,
      done: false,
      event,
      priority: null,
    });
  }
  for (const block of blocks) {
    const start = wallClock(block.starts_at, timeZone);
    const end = wallClock(block.ends_at, timeZone);
    const span = spanOnDay(start, end, day);
    if (!span) continue;
    shown.add(block.task_id);
    rows.push({
      key: `block:${block.id}:${block.starts_at}`,
      minutes: span.start,
      time: start.date === day ? clockLabel(span.start) : null,
      end: clockLabel(end.minutes),
      title: block.title,
      detail: oneLine(block.description),
      taskId: block.task_id,
      blockId: block.id,
      done: block.status === "done" || block.status === "archived",
      event: null,
      priority: block.priority,
    });
  }
  for (const task of tasks) {
    if (shown.has(task.id)) continue;
    if (task.deadline?.slice(0, 10) !== day) continue;
    rows.push({
      key: `task:${task.id}`,
      minutes: null,
      time: null,
      end: null,
      title: task.title,
      detail: oneLine(task.description),
      taskId: task.id,
      blockId: null,
      done: task.status === "done" || task.status === "archived",
      event: null,
      priority: task.priority,
    });
  }
  rows.sort((left, right) => {
    if (left.minutes === null && right.minutes === null) return left.title.localeCompare(right.title, "ru");
    if (left.minutes === null) return 1;
    if (right.minutes === null) return -1;
    if (left.minutes !== right.minutes) return left.minutes - right.minutes;
    return left.title.localeCompare(right.title, "ru");
  });
  return rows.map((row) => ({
    key: row.key,
    time: row.time,
    end: row.end,
    title: row.title,
    detail: row.detail,
    taskId: row.taskId,
    blockId: row.blockId,
    done: row.done,
    event: row.event,
    priority: row.priority,
  }));
}
