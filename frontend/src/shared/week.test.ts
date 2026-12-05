import { addDays, addMonths, anchoredScroll, blockSnapMinutes, continuesAfter, formatMonth, formatRange, gridDays, hourHeightFor, isWeekend, leadingBlanks, monthCells, orderedWeekdays, outsideWork, scrollOffset, showQuarterLines, slotMinutes, spanOnDay, startOfWeek, todayIso, wallClock, zonedStamp, zoomedHourHeight } from "./week";

test("month keeps the day and clamps the end of a short month", () => {
  expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  expect(addMonths("2026-03-15", -1)).toBe("2026-02-15");
});

test("month grid starts on the account week start", () => {
  expect(monthCells("2026-11-11", 1)[0]).toBe("2026-10-26");
  expect(monthCells("2026-11-11", 1)).toHaveLength(42);
  expect(formatMonth("2026-11-11")).toBe("ноябрь 2026");
});

test("week starts on Monday by default", () => {
  expect(startOfWeek("2026-11-11", 1)).toBe("2026-11-09");
});

test("work hours stay on the field and the weekend steps back for the whole day", () => {
  expect(isWeekend("2026-11-14")).toBe(true);
  expect(isWeekend("2026-11-15")).toBe(true);
  expect(isWeekend("2026-11-13")).toBe(false);
  expect(outsideWork("2026-11-13", 7, 8, 18)).toEqual({ off: true, edge: false });
  expect(outsideWork("2026-11-13", 8, 8, 18)).toEqual({ off: false, edge: true });
  expect(outsideWork("2026-11-13", 12, 8, 18)).toEqual({ off: false, edge: false });
  expect(outsideWork("2026-11-13", 18, 8, 18)).toEqual({ off: true, edge: true });
  expect(outsideWork("2026-11-14", 7, 8, 18)).toEqual({ off: true, edge: false });
  expect(outsideWork("2026-11-14", 12, 8, 18)).toEqual({ off: true, edge: false });
  expect(outsideWork("2026-11-15", 8, 8, 18)).toEqual({ off: true, edge: false });
  expect(outsideWork("2026-11-13", 9, 18, 8)).toEqual({ off: false, edge: false });
});

test("week can start on Sunday", () => {
  expect(startOfWeek("2026-11-11", 7)).toBe("2026-11-08");
  expect(orderedWeekdays(1).map((day) => day.code)).toEqual(["MO", "TU", "WE", "TH", "FR", "SA", "SU"]);
  expect(orderedWeekdays(7).map((day) => day.code)).toEqual(["SU", "MO", "TU", "WE", "TH", "FR", "SA"]);
  expect(leadingBlanks(2026, 11, 1)).toBe(6);
  expect(leadingBlanks(2026, 11, 7)).toBe(0);
});

test("seven days start on the focused day", () => {
  const days = gridDays("days7", "2026-11-13", 1);
  expect(days[0]).toBe("2026-11-13");
  expect(days).toHaveLength(7);
  expect(days[6]).toBe("2026-11-19");
});

test("two weeks start on the focused week", () => {
  const days = gridDays("fortnight", "2026-11-13", 1);
  expect(days[0]).toBe("2026-11-09");
  expect(days).toHaveLength(14);
  expect(days[7]).toBe("2026-11-16");
  expect(days[13]).toBe("2026-11-22");
});

test("addDays crosses a month", () => {
  expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
});

test("a click on the grid snaps to a quarter hour", () => {
  expect(slotMinutes(0, 64)).toBe(0);
  expect(slotMinutes(80, 64)).toBe(75);
  expect(slotMinutes(24 * 64, 64)).toBe(23 * 60);
});

test("a dragged block snaps from its top edge", () => {
  expect(blockSnapMinutes(80, 20, 0, 60)).toBe(60);
  expect(blockSnapMinutes(70, 20, 0, 60)).toBe(45);
  expect(blockSnapMinutes(50, 0, 0, 60)).toBe(45);
});

test("hour height fits eight hours and stays readable", () => {
  expect(hourHeightFor(960)).toBe(120);
  expect(hourHeightFor(480)).toBe(64);
});

test("ctrl-wheel zooms the hour and keeps the time under the pointer", () => {
  expect(zoomedHourHeight(100, -100, 800)).toBeGreaterThan(100);
  expect(zoomedHourHeight(64, 100, 800)).toBe(64);
  expect(zoomedHourHeight(800, -100, 800)).toBe(800);
  expect(showQuarterLines(95)).toBe(false);
  expect(showQuarterLines(96)).toBe(true);
  expect(anchoredScroll(100, 40, 80, 160)).toBe(240);
});

test("view opens at work start while the current time is inside", () => {
  expect(scrollOffset({ viewportHeight: 720, hourHeight: 60, dayStartHour: 8, nowMinutes: 10 * 60 })).toBe(480);
});

test("view follows the current time when it is outside working hours", () => {
  expect(scrollOffset({ viewportHeight: 720, hourHeight: 60, dayStartHour: 8, nowMinutes: 6 * 60 + 30 })).toBe(330);
  expect(scrollOffset({ viewportHeight: 720, hourHeight: 60, dayStartHour: 8, nowMinutes: 22 * 60 })).toBe(720);
});

test("date range includes the year", () => {
  expect(formatRange("2026-11-09", "2026-11-15")).toBe("9 ноября — 15 ноября 2026");
  expect(formatRange("2026-12-28", "2027-01-03")).toBe("28 декабря 2026 — 3 января 2027");
});

test("slot time is stored as the account timezone", () => {
  expect(zonedStamp("2026-11-11", 10 * 60, "Europe/Moscow")).toBe("2026-11-11T07:00:00.000Z");
  expect(wallClock("2026-11-11T07:00:00.000Z", "Europe/Moscow")).toEqual({
    date: "2026-11-11",
    minutes: 600,
  });
});

test("a span is the part of an interval on that day", () => {
  expect(spanOnDay({ date: "2026-11-12", minutes: 60 }, { date: "2026-11-12", minutes: 120 }, "2026-11-12")).toEqual({ start: 60, end: 120 });
  expect(spanOnDay({ date: "2026-11-11", minutes: 22 * 60 }, { date: "2026-11-12", minutes: 60 }, "2026-11-12")).toEqual({ start: 0, end: 60 });
  expect(spanOnDay({ date: "2026-11-11", minutes: 60 }, { date: "2026-11-11", minutes: 120 }, "2026-11-12")).toBeNull();
  expect(spanOnDay({ date: "2026-11-13", minutes: 23 * 60 + 50 }, { date: "2026-11-14", minutes: 50 }, "2026-11-13")).toEqual({ start: 23 * 60 + 50, end: 24 * 60 });
  expect(spanOnDay({ date: "2026-11-13", minutes: 23 * 60 + 50 }, { date: "2026-11-14", minutes: 50 }, "2026-11-14")).toEqual({ start: 0, end: 50 });
  expect(continuesAfter({ date: "2026-11-14", minutes: 50 }, "2026-11-13")).toBe(true);
  expect(continuesAfter({ date: "2026-11-14", minutes: 0 }, "2026-11-13")).toBe(false);
  expect(continuesAfter({ date: "2026-11-13", minutes: 23 * 60 + 50 }, "2026-11-13")).toBe(false);
});

test("today uses the account timezone", () => {
  const instant = new Date("2026-11-10T21:30:00Z");
  expect(todayIso("Europe/Moscow", instant)).toBe("2026-11-11");
  expect(todayIso("UTC", instant)).toBe("2026-11-10");
});
