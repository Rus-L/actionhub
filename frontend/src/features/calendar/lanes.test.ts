import { assignLanes } from "./lanes";

test("overlapping intervals stand side by side", () => {
  const laid = assignLanes([
    { item: "задача", start: 60, end: 120 },
    { item: "событие", start: 90, end: 150 },
  ]);
  expect(laid.map((row) => [row.item, row.lane, row.lanes])).toEqual([
    ["задача", 0, 2],
    ["событие", 1, 2],
  ]);
});

test("a card outside the overlap keeps the full column", () => {
  const laid = assignLanes([
    { item: "утро", start: 60, end: 120 },
    { item: "пересечение", start: 90, end: 150 },
    { item: "позже", start: 200, end: 260 },
  ]);
  const lanes = Object.fromEntries(laid.map((row) => [row.item, row.lanes]));
  expect(lanes["утро"]).toBe(2);
  expect(lanes["пересечение"]).toBe(2);
  expect(lanes["позже"]).toBe(1);
});

test("intervals that only touch share a lane", () => {
  const laid = assignLanes([
    { item: "утро", start: 60, end: 120 },
    { item: "день", start: 120, end: 180 },
  ]);
  expect(laid.every((row) => row.lane === 0 && row.lanes === 1)).toBe(true);
});
