import { groupTasks, type Groupable } from "./taskGroups";

export type TodayKey = "overdue" | "due" | "priority" | "work";

export type TodayTask = Groupable & {
  id: string;
  title: string;
  deadline: string | null;
  schedule_on?: string | null;
};

export type TodayGroup<T> = { key: string; title: string; tasks: T[] };

export type TodaySection<T> = {
  key: TodayKey;
  title: string;
  tasks: T[];
  groups: TodayGroup<T>[] | null;
};

const TITLES: Record<TodayKey, string> = {
  overdue: "Просроченные дедлайны",
  due: "Дедлайн сегодня",
  priority: "Приоритетные задачи",
  work: "Задачи в работе",
};

export function todayBlocks<T extends TodayTask>(tasks: readonly T[], today: string, hidden: readonly string[]): TodaySection<T>[] {
  const closed = new Set(["done", "archived", ...hidden]);
  const live = tasks.filter((task) => !closed.has(task.status) && task.status !== "series");
  const byTitle = (left: T, right: T) => left.title.localeCompare(right.title, "ru") || left.id.localeCompare(right.id);
  const day = (task: T) => (task.schedule_on ? task.schedule_on : (task.deadline?.slice(0, 10) ?? ""));
  const overdue = live
    .filter((task) => day(task).length === 10 && day(task) < today)
    .sort((left, right) => day(left).localeCompare(day(right)) || byTitle(left, right));
  const due = live
    .filter((task) => day(task) === today)
    .sort((left, right) => (left.priority ?? 3) - (right.priority ?? 3) || byTitle(left, right));
  const priority = live.filter((task) => (task.priority ?? 3) === 1).sort(byTitle);
  const working = live.filter((task) => task.status === "in_progress").sort(byTitle);
  const groups = groupTasks(working, "project")?.map((group) => ({
    key: group.key,
    title: group.title,
    tasks: [...group.tasks].sort(byTitle),
  })) ?? [];
  const sections: TodaySection<T>[] = [
    { key: "overdue", title: TITLES.overdue, tasks: overdue, groups: null },
    { key: "due", title: TITLES.due, tasks: due, groups: null },
    { key: "priority", title: TITLES.priority, tasks: priority, groups: null },
    { key: "work", title: TITLES.work, tasks: working, groups },
  ];
  return sections.filter((section) => section.tasks.length > 0);
}
