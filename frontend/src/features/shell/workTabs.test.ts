import { bindDraft, closeOtherTabs, closeTab, openBoard, openDraft, openNote } from "./workTabs";

test("opening the same note returns to its tab", () => {
  const first = openNote([], "a", "Первая");
  const second = openNote(first.tabs, "b", "Вторая");
  const again = openNote(second.tabs, "a", "Первая");
  expect(again.tabs.map((tab) => tab.kind === "note" ? tab.id : tab.kind)).toEqual(["a", "b"]);
  expect(again.active).toBe("a");
});

test("a new note stays one draft tab", () => {
  const first = openDraft([]);
  const second = openDraft(first.tabs);
  expect(second.tabs).toEqual([{ kind: "draft", title: "" }]);
  expect(second.active).toBe("draft");
  const saved = bindDraft(second.tabs, "a", "Название");
  expect(saved.tabs).toEqual([{ kind: "note", id: "a", title: "Название" }]);
  expect(saved.active).toBe("a");
});

test("close others keeps the clicked tab, the calendar and the board", () => {
  const notes = openNote(openNote([], "a", "А").tabs, "b", "Б");
  const withDraft = openDraft(notes.tabs);
  const board = openBoard(withDraft.tabs);
  const kept = closeOtherTabs(board.tabs, "a");
  expect(kept.tabs.map((tab) => tab.kind === "note" ? tab.id : tab.kind)).toEqual(["board", "a"]);
  expect(kept.active).toBe("a");
  const calendar = closeOtherTabs(board.tabs, "calendar");
  expect(calendar.tabs.map((tab) => tab.kind)).toEqual(["board"]);
  expect(calendar.active).toBe("calendar");
  const onBoard = closeOtherTabs(board.tabs, "board");
  expect(onBoard.tabs.map((tab) => tab.kind)).toEqual(["board"]);
  expect(onBoard.active).toBe("board");
});

test("the board tab stays first and cannot be closed", () => {
  const notes = openNote([], "a", "А");
  const board = openBoard(notes.tabs);
  expect(board.tabs.map((tab) => tab.kind)).toEqual(["board", "note"]);
  expect(openBoard(board.tabs).tabs).toHaveLength(2);
  const closed = closeTab(board.tabs, "board", "board");
  expect(closed.tabs.map((tab) => tab.kind)).toEqual(["board", "note"]);
  expect(closed.active).toBe("board");
  const last = closeTab(closed.tabs, "a", "a");
  expect(last.active).toBe("board");
  expect(last.tabs.map((tab) => tab.kind)).toEqual(["board"]);
});
