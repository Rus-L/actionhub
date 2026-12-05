import { areaBox, areaLine, fittedArea } from "./controls";

test("a text block starts at its rows and stops at the cap", () => {
  expect(areaLine(14)).toBe(20);
  expect(areaBox(14, 3)).toBe(72);
  expect(areaBox(14, 10)).toBe(212);
  expect(areaBox(14, 20)).toBe(412);
  expect(fittedArea(40, 72, 212)).toEqual({ height: 72, scroll: false });
  expect(fittedArea(120, 72, 212)).toEqual({ height: 120, scroll: false });
  expect(fittedArea(400, 72, 212)).toEqual({ height: 212, scroll: true });
  expect(fittedArea(500, 212, 412)).toEqual({ height: 412, scroll: true });
});
