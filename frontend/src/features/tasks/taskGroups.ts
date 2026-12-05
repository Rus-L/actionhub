import { TASK_STATUS_OPTIONS, type TaskStatus } from "../../api/work";
import type { TaskGrouping } from "../../store/viewState";

export type Groupable = {
  status: TaskStatus;
  priority: 1 | 2 | 3 | 4 | null;
  project_id: string | null;
  project_title: string | null;
  board_order?: number | null;
};

export function sortBoard<T extends { board_order?: number | null }>(tasks: T[]): T[] {
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((left, right) => {
      const a = left.task.board_order;
      const b = right.task.board_order;
      if (a == null && b == null) return left.index - right.index;
      if (a == null) return 1;
      if (b == null) return -1;
      return a - b || left.index - right.index;
    })
    .map((row) => row.task);
}

export function placeInCell(statusIds: string[], cellIds: string[], movingId: string, beforeId: string | null): string[] {
  const cell = new Set(cellIds.filter((id) => id !== movingId));
  const rest = statusIds.filter((id) => id !== movingId);
  if (beforeId != null && rest.includes(beforeId)) {
    const at = rest.indexOf(beforeId);
    return [...rest.slice(0, at), movingId, ...rest.slice(at)];
  }
  let last = -1;
  rest.forEach((id, index) => {
    if (cell.has(id)) last = index;
  });
  if (last < 0) return [...rest, movingId];
  return [...rest.slice(0, last + 1), movingId, ...rest.slice(last + 1)];
}

export type TaskGroup<T> = { key: string; title: string; tasks: T[] };

export type LaneFields = {
  priority?: 1 | 2 | 3 | 4;
  project_id?: string | null;
  project_title?: string | null;
};

export function laneFields(key: string, title: string): LaneFields {
  if (key.startsWith("priority:")) {
    const value = Number(key.slice("priority:".length));
    if (value === 1 || value === 2 || value === 3 || value === 4) return { priority: value };
    return {};
  }
  if (key.startsWith("project:")) {
    const id = key.slice("project:".length);
    return id ? { project_id: id, project_title: title } : { project_id: null, project_title: null };
  }
  return {};
}

const PRIORITY = [
  { value: 1, title: "Высокий" },
  { value: 2, title: "Средний" },
  { value: 3, title: "Обычный" },
  { value: 4, title: "Низкий" },
] as const;

export function groupTasks<T extends Groupable>(tasks: T[], grouping: TaskGrouping): TaskGroup<T>[] | null {
  if (grouping === "none") return null;
  if (grouping === "status") {
    return TASK_STATUS_OPTIONS.map((item) => ({
      key: `status:${item.value}`,
      title: item.label,
      tasks: sortBoard(tasks.filter((task) => task.status === item.value)),
    })).filter((group) => group.tasks.length > 0);
  }
  if (grouping === "priority") {
    return PRIORITY.map((item) => ({
      key: `priority:${item.value}`,
      title: item.title,
      tasks: tasks.filter((task) => (task.priority ?? 3) === item.value),
    })).filter((group) => group.tasks.length > 0);
  }
  const prefix = "project";
  const emptyTitle = "Без проекта";
  const order: string[] = [];
  const buckets = new Map<string, TaskGroup<T>>();
  for (const task of tasks) {
    const id = task.project_id ?? "";
    const key = `${prefix}:${id}`;
    let group = buckets.get(key);
    if (!group) {
      const named = task.project_title?.trim();
      group = { key, title: id && named ? named : emptyTitle, tasks: [] };
      buckets.set(key, group);
      order.push(key);
    }
    group.tasks.push(task);
  }
  const named = order.filter((key) => !key.endsWith(":")).sort((left, right) =>
    (buckets.get(left)?.title ?? "").localeCompare(buckets.get(right)?.title ?? "", "ru"),
  );
  const empty = order.filter((key) => key.endsWith(":"));
  return [...named, ...empty].map((key) => buckets.get(key)!);
}
