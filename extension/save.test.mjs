import assert from "node:assert/strict";
import test from "node:test";

import { pageTask, selectionTask } from "./save.mjs";

test("page becomes a task with the title and the address", () => {
  const task = pageTask("  Заметка  ", "https://example.com/page");
  assert.equal(task.title, "Заметка");
  assert.deepEqual(task.links, ["https://example.com/page"]);
  assert.equal(task.description, undefined);
  assert.equal(pageTask("   ", "https://example.com/page").title, "https://example.com/page");
});

test("selection becomes the task text", () => {
  const task = selectionTask("Первая строка\nвесь выделенный текст", "https://example.com/page");
  assert.equal(task.title, "Первая строка");
  assert.equal(task.description, "Первая строка\nвесь выделенный текст");
  assert.deepEqual(task.links, ["https://example.com/page"]);
});
