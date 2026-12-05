import { clockLabel, durationChoices, durationFieldLabel, durationFromEnd, durationLength, endOnDay, parseClock, parseDuration, startMarks } from "./eventTime";

test("start list steps by five minutes and a typed time still parses", () => {
  const marks = startMarks();
  expect(marks[0]).toBe(0);
  expect(marks[1]).toBe(5);
  expect(marks).toContain(10 * 60 + 5);
  expect(marks).not.toContain(10 * 60 + 7);
  expect(parseClock("10:07")).toBe(10 * 60 + 7);
  expect(parseClock("9:00")).toBe(9 * 60);
});

test("duration list keeps hours and minutes in fixed columns", () => {
  expect(durationChoices().slice(0, 6)).toEqual([15, 30, 45, 60, 90, 120]);
  expect(durationChoices()[6]).toBe(75);
  expect(durationChoices().at(-1)).toBe(8 * 60);
  expect(new Set(durationChoices()).size).toBe(durationChoices().length);
  expect(durationLength(15)).toBe("0 ч 15 мин");
  expect(durationLength(60)).toBe("1 ч 00 мин");
  expect(durationLength(75)).toBe("1 ч 15 мин");
  expect(clockLabel(10 * 60 + 75)).toBe("11:15");
  expect(durationFieldLabel(75)).toBe("1:15");
  expect(parseDuration("32")).toBe(32);
  expect(parseDuration("0:32")).toBe(32);
  expect(parseDuration("1:02")).toBe(62);
});

test("a typed end time is the duration from the start", () => {
  expect(durationFromEnd(9 * 60, 9 * 60 + 45)).toBe(45);
  expect(durationFromEnd(23 * 60, 30)).toBe(90);
  expect(durationFromEnd(9 * 60, 9 * 60)).toBe(24 * 60);
});

test("an event that passes midnight keeps its full duration", () => {
  expect(endOnDay("2026-11-11", 23 * 60 + 45, "2026-11-12", 15)).toBe(24 * 60 + 15);
});
