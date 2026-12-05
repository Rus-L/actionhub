import { allDayChips, monthChips, visibleChipCount } from "./monthChips";

const zone = "Europe/Moscow";

test("month lines show the start time and leave untimed tasks last", () => {
  const chips = monthChips(
    "2026-11-11",
    [
      { id: "late", title: "Стенд", starts_at: "2026-11-11T12:00:00.000Z", ends_at: "2026-11-11T12:30:00.000Z" },
      { id: "early", title: "Дейли", starts_at: "2026-11-11T07:00:00.000Z", ends_at: "2026-11-11T07:30:00.000Z" },
    ],
    [{ id: "block", task_id: "task-1", title: "Блок", status: "done" as const, starts_at: "2026-11-11T08:00:00.000Z", ends_at: "2026-11-11T08:30:00.000Z" }],
    [
      { id: "task-1", title: "Уже на сетке", status: "todo" as const, due_at: "2026-11-11T00:00:00.000Z", deadline: null },
      { id: "task-2", title: "Срок", status: "todo" as const, due_at: null, deadline: "2026-11-11T00:00:00.000Z" },
    ],
    zone,
  );
  expect(chips.map((chip) => [chip.time, chip.title])).toEqual([
    ["10:00", "Дейли"],
    ["11:00", "Блок"],
    ["15:00", "Стенд"],
    [null, "Срок"],
  ]);
});

test("a span that continues from yesterday has no new clock", () => {
  const chips = monthChips(
    "2026-11-12",
    [{ id: "night", title: "Ночь", starts_at: "2026-11-11T19:00:00.000Z", ends_at: "2026-11-12T01:00:00.000Z" }],
    [],
    [],
    zone,
  );
  expect(chips).toEqual([{ key: "event:night:2026-11-11T19:00:00.000Z", title: "Ночь", time: null, taskId: null, eventId: "night", startsAt: "2026-11-11T19:00:00.000Z", blockId: null, done: false, priority: null }]);
});

test("an all-day line is the deadline and nothing with a clock", () => {
  const chips = allDayChips(
    "2026-11-11",
    [
      { id: "task-2", title: "Срок", status: "todo" as const, due_at: null, deadline: "2026-11-11T00:00:00.000Z", priority: 1 },
      { id: "task-3", title: "Другой день", status: "todo" as const, due_at: null, deadline: "2026-11-12T00:00:00.000Z" },
      { id: "task-4", title: "Без срока", status: "todo" as const, due_at: null, deadline: null },
    ],
    zone,
  );
  expect(chips.map((chip) => [chip.time, chip.title, chip.taskId, chip.priority])).toEqual([[null, "Срок", "task-2", 1]]);
});

test("every chip stays when the card is tall enough", () => {
  expect(visibleChipCount(44, 14, 1, 14, 3)).toBe(3);
});

test("the last line is left for the hidden count", () => {
  expect(visibleChipCount(43, 14, 1, 14, 3)).toBe(1);
  expect(visibleChipCount(28, 14, 1, 14, 3)).toBe(0);
  expect(visibleChipCount(0, 14, 1, 14, 3)).toBe(0);
});
