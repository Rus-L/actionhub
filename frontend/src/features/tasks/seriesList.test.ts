import { boardTasks, listSplit, occurrenceWhen, seriesNest } from "./seriesList";

const series = { id: "series", status: "series", parent_id: null, block_start: null };
const current = { id: "now", status: "todo", parent_id: "series", block_start: "2026-12-08T13:00:00Z" };
const older = [
  { id: "d1", status: "done", parent_id: "series", block_start: "2026-12-01T13:00:00Z" },
  { id: "d2", status: "done", parent_id: "series", block_start: "2026-11-24T13:00:00Z" },
  { id: "d3", status: "archived", parent_id: "series", block_start: "2026-11-17T13:00:00Z" },
  { id: "d4", status: "done", parent_id: "series", block_start: "2026-11-10T13:00:00Z" },
];

test("a series list keeps the open occurrence and three latest finished ones", () => {
  const nest = seriesNest([series, current, ...older], "series");
  expect(nest.current?.id).toBe("now");
  expect(nest.recent.map((item) => item.id)).toEqual(["d1", "d2", "d3"]);
  expect(nest.hidden).toBe(1);
});

test("the board shows a due occurrence and leaves a future new one aside", () => {
  const plain = { id: "plain", status: "todo", parent_id: null, block_start: null };
  const future = { id: "later", status: "todo", parent_id: "series", block_start: "2027-12-06T14:00:00Z" };
  const early = { id: "early", status: "in_progress", parent_id: "series", block_start: "2027-12-06T14:00:00Z" };
  const rows = [series, current, future, early, ...older, plain];
  expect(boardTasks(rows, "2026-12-08", "Europe/Moscow").map((item) => item.id)).toEqual(["now", "early", "plain"]);
  expect(boardTasks(rows, "2026-12-05", "Europe/Moscow").map((item) => item.id)).toEqual(["early", "plain"]);
});

test("a future new series stays in the series group", () => {
  const plain = { id: "plain", status: "todo", parent_id: null, block_start: null };
  const future = { id: "later", status: "todo", parent_id: "series", block_start: "2027-12-06T14:00:00Z" };
  const split = listSplit([series, future, plain], "2026-12-05", "Europe/Moscow");
  expect(split.work.map((item) => item.id)).toEqual(["plain"]);
  expect(split.series.map((item) => item.id)).toEqual(["series"]);
});

test("an occurrence line is the block date", () => {
  expect(occurrenceWhen("2026-12-08T13:00:00Z", "Europe/Moscow")).toBe("8 дек., 16:00");
});

test("a yearly new occurrence enters the list 15 days ahead", () => {
  const yearly = { ...series, rrule: "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=21" };
  const onTime = { id: "on-time", status: "todo", parent_id: "series", block_start: "2026-12-21T13:00:00Z" };
  const early = { id: "early", status: "todo", parent_id: "series", block_start: "2026-12-22T13:00:00Z" };
  expect(listSplit([yearly, onTime], "2026-12-06", "Europe/Moscow").work.map((item) => item.id)).toEqual(["on-time"]);
  expect(listSplit([yearly, early], "2026-12-06", "Europe/Moscow").work.map((item) => item.id)).toEqual([]);
});

test("a monthly new occurrence enters the list 3 days ahead", () => {
  const monthly = { ...series, rrule: "FREQ=MONTHLY;BYMONTHDAY=8" };
  const onTime = { id: "on-time", status: "todo", parent_id: "series", block_start: "2026-12-08T13:00:00Z" };
  const early = { id: "early", status: "todo", parent_id: "series", block_start: "2026-12-09T13:00:00Z" };
  expect(boardTasks([monthly, onTime], "2026-12-05", "Europe/Moscow").map((item) => item.id)).toEqual(["on-time"]);
  expect(boardTasks([monthly, early], "2026-12-05", "Europe/Moscow").map((item) => item.id)).toEqual([]);
});
