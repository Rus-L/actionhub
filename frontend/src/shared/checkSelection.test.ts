import { CHECK_OPEN } from "./checks";
import { lineCoverage, replaceSelection, rowIndexAt, selectionText, stepHorizontal } from "./checkSelection";

test("a selection across lines keeps the checkbox mark when the line is taken from the start", () => {
  const value = `${CHECK_OPEN}одна\nдве\nтри`;
  expect(selectionText(value, { line: 0, caret: 0 }, { line: 1, caret: 2 })).toBe(`${CHECK_OPEN}одна\nдв`);
  expect(selectionText(value, { line: 0, caret: 2 }, { line: 2, caret: 0 })).toBe("на\nдве\n");
});

test("replacing a selection leaves the caret where the new text ends", () => {
  const next = replaceSelection("аб\nвг\nде", { line: 0, caret: 1 }, { line: 2, caret: 1 }, "X");
  expect(next).toEqual({ value: "аXе", line: 0, caret: 2 });
});

test("a covered middle line is fully selected and a collapsed range covers nothing", () => {
  expect(lineCoverage({ line: 0, caret: 1 }, { line: 2, caret: 1 }, 1, 4)).toEqual({ from: 0, to: 4, full: true });
  expect(lineCoverage({ line: 1, caret: 2 }, { line: 1, caret: 2 }, 1, 4)).toBeNull();
});

test("a pointer y lands on the row under it and clamps outside the text", () => {
  const rows = [
    { top: 10, bottom: 30 },
    { top: 30, bottom: 50 },
    { top: 60, bottom: 80 },
  ];
  expect(rowIndexAt(rows, 40)).toBe(1);
  expect(rowIndexAt(rows, 0)).toBe(0);
  expect(rowIndexAt(rows, 100)).toBe(2);
  expect(rowIndexAt(rows, 55)).toBe(1);
});

test("horizontal steps cross the line break", () => {
  const lines = ["аб", "в"];
  expect(stepHorizontal(lines, { line: 0, caret: 2 }, 1)).toEqual({ line: 1, caret: 0 });
  expect(stepHorizontal(lines, { line: 1, caret: 0 }, -1)).toEqual({ line: 0, caret: 2 });
});
