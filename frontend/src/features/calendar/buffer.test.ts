import { bufferCaption, bufferSpans } from "./buffer";

describe("buffer", () => {
  test("caption names the sides that are set", () => {
    expect(bufferCaption(15, 10)).toBe("15 мин до, 10 мин после");
    expect(bufferCaption(15, null)).toBe("15 мин до");
    expect(bufferCaption(null, 10)).toBe("10 мин после");
    expect(bufferCaption(60, 65)).toBe("1 ч до, 1 ч 5 мин после");
    expect(bufferCaption(null, null)).toBe("");
  });

  test("a buffer before midnight spills onto the previous day", () => {
    const item = {
      key: "event",
      startsAt: "2026-11-10T00:10:00Z",
      endsAt: "2026-11-10T01:00:00Z",
      before: 30,
      after: null,
    };
    const previous = bufferSpans("2026-11-09", "UTC", [item]);
    expect(previous).toEqual([{ key: "event", start: 23 * 60 + 40, end: 24 * 60 }]);
    const same = bufferSpans("2026-11-10", "UTC", [item]);
    expect(same).toEqual([{ key: "event:before", start: 0, end: 10 }]);
  });
});
