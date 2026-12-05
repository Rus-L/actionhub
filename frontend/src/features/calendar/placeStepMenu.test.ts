import { placeStepMenu } from "./placeStepMenu";

test("a menu near the bottom of the screen opens upward and stays inside", () => {
  const placed = placeStepMenu({
    fieldTop: 700,
    fieldBottom: 732,
    fieldLeft: 40,
    menuWidth: 248,
    viewportWidth: 400,
    viewportHeight: 760,
  });
  expect(placed.bottom).toBe(760 - 700 + 4);
  expect(placed.top).toBeUndefined();
  expect(placed.maxHeight).toBeLessThanOrEqual(700 - 4 - 12);
  expect((placed.bottom ?? 0) + 0).toBeGreaterThan(0);
});

test("a menu with room below opens downward", () => {
  const placed = placeStepMenu({
    fieldTop: 80,
    fieldBottom: 112,
    fieldLeft: 40,
    menuWidth: 148,
    viewportWidth: 800,
    viewportHeight: 760,
  });
  expect(placed.top).toBe(116);
  expect(placed.maxHeight).toBe(240);
});

test("a tall calendar opens upward when the month does not fit below the field", () => {
  const placed = placeStepMenu({
    fieldTop: 640,
    fieldBottom: 672,
    fieldLeft: 40,
    menuWidth: 280,
    viewportWidth: 800,
    viewportHeight: 760,
    preferredHeight: 340,
  });
  expect(placed.top).toBeUndefined();
  expect(placed.bottom).toBe(760 - 640 + 4);
  expect(placed.maxHeight).toBeGreaterThanOrEqual(340);
});

test("a tall calendar stays below the field when the month fits there", () => {
  const placed = placeStepMenu({
    fieldTop: 80,
    fieldBottom: 112,
    fieldLeft: 40,
    menuWidth: 280,
    viewportWidth: 800,
    viewportHeight: 760,
    preferredHeight: 340,
  });
  expect(placed.top).toBe(116);
  expect(placed.maxHeight).toBeGreaterThanOrEqual(340);
});
