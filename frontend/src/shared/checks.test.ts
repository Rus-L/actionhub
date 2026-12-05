import {
  CHECK_DONE,
  CHECK_OPEN,
  breakLine,
  continueCheck,
  insertCheck,
  mergeForward,
  removeMarkOrMerge,
  normalizeChecks,
  replaceLineText,
  toggleCheck,
} from "./checks";

test("a checkbox at the end of a line continues on the next line unchecked", () => {
  const source = `${CHECK_DONE}купить`;
  expect(continueCheck(source, source.length)).toEqual({
    value: `${CHECK_DONE}купить\n${CHECK_OPEN}`,
    caret: source.length + 1 + CHECK_OPEN.length,
  });
});

test("enter in the middle of a checkbox line stays a plain break", () => {
  const source = `${CHECK_OPEN}купить`;
  expect(continueCheck(source, CHECK_OPEN.length + 2)).toBeNull();
  expect(continueCheck("обычная строка", "обычная строка".length)).toBeNull();
});

test("the checkbox button marks the start of the current line once", () => {
  expect(insertCheck("текст", 2)).toEqual({ value: `${CHECK_OPEN}текст`, caret: 2 + CHECK_OPEN.length });
  const marked = `${CHECK_OPEN}текст`;
  expect(insertCheck(marked, marked.length)).toEqual({ value: marked, caret: marked.length });
});

test("enter at the end of a checkbox line starts the next line unchecked", () => {
  const body = "купить";
  expect(breakLine(`${CHECK_DONE}${body}`, 0, body.length, body.length, false)).toEqual({
    value: `${CHECK_DONE}${body}\n${CHECK_OPEN}`,
    line: 1,
    caret: 0,
  });
});

test("enter on an empty checkbox line removes that checkbox", () => {
  expect(breakLine(`${CHECK_OPEN}купить\n${CHECK_OPEN}`, 1, 0, 0, false)).toEqual({
    value: `${CHECK_OPEN}купить\n`,
    line: 1,
    caret: 0,
  });
  expect(breakLine(CHECK_DONE, 0, 0, 0, false)).toEqual({ value: "", line: 0, caret: 0 });
  expect(continueCheck(`${CHECK_OPEN}купить\n${CHECK_OPEN}`, `${CHECK_OPEN}купить\n${CHECK_OPEN}`.length)).toEqual({
    value: `${CHECK_OPEN}купить\n`,
    caret: `${CHECK_OPEN}купить\n`.length,
  });
});

test("enter in the middle of a checkbox line leaves the remainder plain", () => {
  const at = "купить".length;
  expect(breakLine(`${CHECK_OPEN}купить молоко`, 0, at, at, false).value).toBe(`${CHECK_OPEN}купить\n молоко`);
  expect(breakLine("обычная", 0, "обычная".length, "обычная".length, false).value).toBe("обычная\n");
});

test("backspace removes the checkbox before it joins the previous line", () => {
  expect(removeMarkOrMerge(`${CHECK_OPEN}купить`, 0)).toEqual({ value: "купить", line: 0, caret: 0 });
  expect(removeMarkOrMerge("один\nдва", 1)).toEqual({ value: "одиндва", line: 0, caret: "один".length });
});

test("delete at the end joins the next line without its checkbox", () => {
  expect(mergeForward(`${CHECK_OPEN}один\n${CHECK_DONE}два`, 0)).toEqual({
    value: `${CHECK_OPEN}одиндва`,
    line: 0,
    caret: "один".length,
  });
});

test("[] and a space at the start of a line become a checkbox", () => {
  expect(replaceLineText("текст", 0, "[] ", 3)).toEqual({
    value: CHECK_OPEN,
    line: 0,
    caret: 0,
    place: true,
  });
  const typed = "[] купить";
  expect(replaceLineText("", 0, typed, typed.length)).toEqual({
    value: `${CHECK_OPEN}купить`,
    line: 0,
    caret: "купить".length,
    place: true,
  });
  expect(replaceLineText("", 0, "[]купить", 2).value).toBe("[]купить");
  expect(replaceLineText("", 0, "см. [] ниже").value).toBe("см. [] ниже");
  expect(replaceLineText(`${CHECK_OPEN}уже`, 0, "[] ещё").value).toBe(`${CHECK_OPEN}[] ещё`);
});

test("pasted brackets at the start of a line become a checkbox", () => {
  expect(normalizeChecks(`[] купить\nобычный\n${CHECK_OPEN}уже`)).toBe(`${CHECK_OPEN}купить\nобычный\n${CHECK_OPEN}уже`);
});

test("clicking a checkbox swaps its mark and keeps the line", () => {
  expect(toggleCheck(`${CHECK_OPEN}молоко\nхлеб`, 0)).toBe(`${CHECK_DONE}молоко\nхлеб`);
  expect(toggleCheck(`${CHECK_DONE}молоко`, 0)).toBe(`${CHECK_OPEN}молоко`);
  expect(toggleCheck("хлеб", 0)).toBe("хлеб");
});
