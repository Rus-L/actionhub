import { pointerMinutes, resizeInstant, showsEndEdge, showsStartEdge } from "./stretch";

test("the bottom edge snaps up to the next quarter hour and stops at midnight", () => {
  expect(resizeInstant("end", "2026-11-13", pointerMinutes(12 * 64 + 8, 64), { date: "2026-11-13", minutes: 10 * 60 }, { date: "2026-11-13", minutes: 11 * 60 })).toEqual({
    date: "2026-11-13",
    minutes: 12 * 60 + 15,
  });
  expect(resizeInstant("end", "2026-11-13", 24 * 60, { date: "2026-11-13", minutes: 22 * 60 }, { date: "2026-11-13", minutes: 23 * 60 })).toEqual({
    date: "2026-11-14",
    minutes: 0,
  });
});

test("the top edge snaps down and keeps at least fifteen minutes", () => {
  expect(resizeInstant("start", "2026-11-13", 10 * 60 + 20, { date: "2026-11-13", minutes: 10 * 60 }, { date: "2026-11-13", minutes: 11 * 60 })).toEqual({
    date: "2026-11-13",
    minutes: 10 * 60 + 15,
  });
  expect(resizeInstant("start", "2026-11-13", 11 * 60, { date: "2026-11-13", minutes: 10 * 60 }, { date: "2026-11-13", minutes: 11 * 60 })).toEqual({
    date: "2026-11-13",
    minutes: 10 * 60 + 45,
  });
  expect(resizeInstant("end", "2026-11-13", 10 * 60, { date: "2026-11-13", minutes: 10 * 60 }, { date: "2026-11-13", minutes: 11 * 60 })).toEqual({
    date: "2026-11-13",
    minutes: 10 * 60 + 15,
  });
});

test("an overnight event stretches on the day that holds the edge", () => {
  const start = { date: "2026-11-13", minutes: 23 * 60 };
  const end = { date: "2026-11-14", minutes: 60 };
  expect(showsStartEdge("2026-11-13", start)).toBe(true);
  expect(showsEndEdge("2026-11-13", end)).toBe(false);
  expect(showsStartEdge("2026-11-14", start)).toBe(false);
  expect(showsEndEdge("2026-11-14", end)).toBe(true);
  expect(resizeInstant("start", "2026-11-13", 23 * 60 + 40, start, end)).toEqual({ date: "2026-11-13", minutes: 23 * 60 + 30 });
  expect(resizeInstant("end", "2026-11-14", 70, start, end)).toEqual({ date: "2026-11-14", minutes: 75 });
  expect(showsEndEdge("2026-11-13", { date: "2026-11-14", minutes: 0 })).toBe(true);
});
