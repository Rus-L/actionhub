import { groupTasks, laneFields, placeInCell, sortBoard } from "./taskGroups";

const high = { status: "todo" as const, priority: 1 as const, project_id: "p2", project_title: "Бета" };
const plain = { status: "done" as const, priority: 3 as const, project_id: "p1", project_title: "Альфа" };
const loose = { status: "todo" as const, priority: null, project_id: null, project_title: null };

test("without grouping the list stays flat", () => {
  expect(groupTasks([high, plain], "none")).toBeNull();
});

test("priority groups keep the high to low order and treat an empty mark as ordinary", () => {
  const groups = groupTasks([plain, loose, high], "priority");
  expect(groups?.map((group) => [group.title, group.tasks.length])).toEqual([
    ["Высокий", 1],
    ["Обычный", 2],
  ]);
  expect(groups?.[1].tasks.map((task) => task.priority)).toEqual([3, null]);
});

test("status groups follow the board order and skip an empty status", () => {
  const groups = groupTasks([plain, loose, high], "status");
  expect(groups?.map((group) => [group.title, group.tasks.length])).toEqual([
    ["Новая", 2],
    ["Готово", 1],
  ]);
});

test("a numbered task stays above one without a number, and the rest keep their order", () => {
  const older = { ...loose, board_order: null };
  const placed = { ...high, board_order: 0 };
  const groups = groupTasks([older, placed], "status");
  expect(groups?.[0].tasks).toEqual([placed, older]);
  expect(sortBoard([older, placed]).map((task) => task.board_order)).toEqual([0, null]);
});

test("a card moves inside its cell and leaves the other tasks where they are", () => {
  expect(placeInCell(["a", "b", "c"], ["a", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  expect(placeInCell(["a", "b", "c"], ["a", "c"], "a", null)).toEqual(["b", "c", "a"]);
  expect(placeInCell(["a", "c"], ["b"], "x", null)).toEqual(["a", "c", "x"]);
  expect(placeInCell(["a", "b", "c"], ["b"], "a", "b")).toEqual(["a", "b", "c"]);
});

test("a swimlane key carries the priority or project of that row", () => {
  expect(laneFields("priority:1", "Высокий")).toEqual({ priority: 1 });
  expect(laneFields("project:p1", "Альфа")).toEqual({ project_id: "p1", project_title: "Альфа" });
  expect(laneFields("project:", "Без проекта")).toEqual({ project_id: null, project_title: null });
});

test("project groups are alphabetical and the empty group is last", () => {
  const tasks = [high, loose, plain];
  expect(groupTasks(tasks, "project")?.map((group) => group.title)).toEqual(["Альфа", "Бета", "Без проекта"]);
});
