import { parseView, visibleCard } from "./viewState";

test("a broken record falls back to the first visit", () => {
  expect(parseView("nope")).toMatchObject({
    section: "tasks",
    scale: "week",
    taskView: "list",
    panelOpen: true,
    panelWidth: 320,
    weekAnchor: null,
    card: null,
  });
});

test("a saved view keeps the calendar, the panel and the open card", () => {
  const view = parseView(JSON.stringify({
    section: "notes",
    panelOpen: false,
    panelWidth: 280.4,
    phone: "notes",
    weekAnchor: "2026-11-14",
    scale: "board",
    calendarScale: "month",
    card: { kind: "event-move", id: "event-1", original: "2026-11-14T06:00:00.000Z" },
  }));
  expect(view).toMatchObject({
    section: "notes",
    lower: null,
    panelOpen: false,
    panelWidth: 280,
    phone: "notes",
    weekAnchor: "2026-11-14",
    scale: "month",
    calendarScale: "month",
    taskView: "board",
    card: { kind: "event-move", id: "event-1", original: "2026-11-14T06:00:00.000Z" },
  });
});

test("a saved grouping and its folded groups return, and an unknown mode does not", () => {
  expect(parseView(JSON.stringify({ taskGrouping: "project", collapsedGroups: ["project:one", 4, ""] }))).toMatchObject({
    taskGrouping: "project",
    collapsedGroups: ["project:one"],
  });
  expect(parseView(JSON.stringify({ taskGrouping: "later" })).taskGrouping).toBe("none");
  expect(parseView(JSON.stringify({ taskGrouping: "status" })).taskGrouping).toBe("status");
  expect(parseView(JSON.stringify({ showArchive: true })).showArchive).toBe(true);
  expect(parseView("{}").showArchive).toBe(false);
  expect(parseView(JSON.stringify({ collapsedColumns: ["done", "done", "later", 1, "todo"] })).collapsedColumns).toEqual(["done", "todo"]);
  expect(parseView(JSON.stringify({ collapsedToday: ["overdue", 1, ""] })).collapsedToday).toEqual(["overdue"]);
  expect(parseView("{}").collapsedToday).toEqual([]);
  expect(parseView(JSON.stringify({ section: "today", phone: "today" }))).toMatchObject({ section: "today", phone: "today" });
  expect(parseView("{}").collapsedColumns).toEqual([]);
});

test("the lower block stays hidden until a section and a split are saved", () => {
  expect(parseView("{}")).toMatchObject({ lower: null, lowerShare: 0.4 });
  expect(parseView(JSON.stringify({ lower: "projects", lowerShare: 0.62 }))).toMatchObject({
    lower: "projects",
    lowerShare: 0.62,
    section: "tasks",
  });
  expect(parseView(JSON.stringify({ section: "labels" }))).toMatchObject({ section: "tasks", lower: "labels" });
  expect(parseView(JSON.stringify({ section: "notes" }))).toMatchObject({ section: "notes", lower: null });
  expect(parseView(JSON.stringify({ lower: "notes" }))).toMatchObject({ section: "notes", lower: null });
  expect(parseView(JSON.stringify({ foldedNotes: ["a", "a", 1, ""] })).foldedNotes).toEqual(["a"]);
  expect(parseView("{}").noteSide).toBe(false);
  expect(parseView(JSON.stringify({ noteSide: true })).noteSide).toBe(true);
  expect(parseView(JSON.stringify({ lowerShare: 0.05 })).lowerShare).toBe(0.2);
  expect(parseView(JSON.stringify({ lower: "tasks" })).lower).toBe(null);
});

test("saved note tabs return and the calendar stays first when the active one is gone", () => {
  expect(parseView("{}")).toMatchObject({ noteTabs: [], boardTab: false, activeTab: "calendar", tasksOpen: true });
  const view = parseView(JSON.stringify({
    noteTabs: [{ id: "n1", title: "План" }, { id: "n1", title: "повтор" }, { id: "n2", title: "  " }],
    boardTab: true,
    activeTab: "n1",
    tasksOpen: true,
  }));
  expect(view.noteTabs).toEqual([{ id: "n1", title: "План" }, { id: "n2", title: "Заметка" }]);
  expect(parseView(JSON.stringify({ noteTabs: [{ id: "n3", title: "План", icon: "folder" }] })).noteTabs)
    .toEqual([{ id: "n3", title: "План", icon: "folder" }]);
  expect(view.boardTab).toBe(true);
  expect(view.activeTab).toBe("n1");
  expect(parseView(JSON.stringify({ noteTabs: [], activeTab: "missing" })).activeTab).toBe("calendar");
});

test("an older board flag opens the board tab and keeps the task block", () => {
  expect(parseView(JSON.stringify({ taskView: "board", scale: "week" }))).toMatchObject({
    boardTab: true,
    activeTab: "board",
    tasksOpen: true,
  });
});

test("a board return scale cannot itself be the board", () => {
  expect(parseView(JSON.stringify({ calendarScale: "board", scale: "agenda" })).calendarScale).toBe("week");
});

test("a card from another screen does not come back with the board", () => {
  const note = { kind: "note" as const, id: "n1" };
  const task = { kind: "task" as const, id: "t1", fromGrid: true };
  const event = { kind: "event" as const, id: "e1", at: "2026-11-14T06:00:00.000Z" };
  expect(visibleCard("board", note)).toBeNull();
  expect(visibleCard("n1", note)).toEqual(note);
  expect(visibleCard("board", task)).toEqual(task);
  expect(visibleCard("board", event)).toBeNull();
  expect(visibleCard("calendar", event)).toEqual(event);
});

test("an older board flag opens the task board and keeps the calendar scale", () => {
  const view = parseView(JSON.stringify({ scale: "board", calendarScale: "day" }));
  expect(view.taskView).toBe("board");
  expect(view.scale).toBe("day");
  expect(view.calendarScale).toBe("day");
});
