import { todayBlocks, type TodayTask } from "./todayBlocks";

function task(patch: Partial<TodayTask> & Pick<TodayTask, "id" | "title">): TodayTask {
  return {
    status: "todo",
    priority: 3,
    project_id: null,
    project_title: null,
    deadline: null,
    ...patch,
  };
}

const today = "2026-12-02";

test("today keeps a task in every block it matches and drops finished work", () => {
  const sections = todayBlocks(
    [
      task({ id: "late-high", title: "Праймкорд", status: "in_progress", priority: 1, deadline: "2026-12-01T00:00:00Z", project_id: "work", project_title: "Работа" }),
      task({ id: "today", title: "Картриджи", deadline: "2026-12-02T00:00:00Z", priority: 2 }),
      task({ id: "high", title: "Метрики", priority: 1, project_id: "work", project_title: "Работа" }),
      task({ id: "plain", title: "Окна", status: "queued" }),
      task({ id: "done", title: "Сделано", status: "done", deadline: "2026-11-01T00:00:00Z", priority: 1 }),
      task({ id: "hidden", title: "Скрыто", status: "waiting", deadline: "2026-11-01T00:00:00Z" }),
    ],
    today,
    ["waiting"],
  );
  expect(sections.map((section) => [section.key, section.tasks.map((item) => item.id)])).toEqual([
    ["overdue", ["late-high"]],
    ["due", ["today"]],
    ["priority", ["high", "late-high"]],
    ["work", ["late-high"]],
  ]);
  expect(sections[3]?.groups).toEqual([{ key: "project:work", title: "Работа", tasks: [expect.objectContaining({ id: "late-high" })] }]);
});

test("a series occurrence is due by its block day", () => {
  const blocks = todayBlocks(
    [
      task({ id: "series", title: "Серия", status: "series" }),
      task({ id: "late", title: "Прошла", schedule_on: "2026-12-01" }),
      task({ id: "today", title: "Сегодня", schedule_on: today }),
    ],
    today,
    [],
  );
  expect(blocks.map((block) => block.key)).toEqual(["overdue", "due"]);
  expect(blocks[0].tasks.map((item) => item.id)).toEqual(["late"]);
  expect(blocks[1].tasks.map((item) => item.id)).toEqual(["today"]);
});

test("an empty today has no blocks", () => {
  expect(todayBlocks([task({ id: "later", title: "Позже", deadline: "2026-12-20T00:00:00Z" })], today, [])).toEqual([]);
});
