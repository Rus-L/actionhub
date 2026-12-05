import { deadlineColor, deadlineHeat } from "./deadline";

test("a deadline before today is red, today is orange, and the next seven days are yellow", () => {
  expect(deadlineHeat("2026-11-18", "2026-11-19")).toBe("past");
  expect(deadlineHeat("2026-11-19T00:00:00Z", "2026-11-19")).toBe("today");
  expect(deadlineHeat("2026-11-20", "2026-11-19")).toBe("soon");
  expect(deadlineHeat("2026-11-26", "2026-11-19")).toBe("soon");
  expect(deadlineHeat("2026-11-27", "2026-11-19")).toBeNull();
  expect(deadlineHeat("2026-12-05", "2026-11-28")).toBe("soon");
  expect(deadlineHeat("", "2026-11-19")).toBeNull();
});

test("yellow is darker on the light theme so the date stays readable", () => {
  expect(deadlineColor("past", false)).toBe("#C62828");
  expect(deadlineColor("today", true)).toBe("#E07A3D");
  expect(deadlineColor("soon", false)).toBe("#A67C00");
  expect(deadlineColor("soon", true)).toBe("#F5C518");
});
