import { noteSaveChanges, noteSnapshot, type NoteSnapshot } from "./noteSave";

function shot(patch: {
  title?: string;
  body?: string;
  links?: string[];
  link_entry?: string;
  label_text?: string;
  project_text?: string;
  icon?: string | null;
} = {}): NoteSnapshot {
  return noteSnapshot({
    title: "Без названия",
    body: "",
    links: [],
    link_entry: "",
    label_text: "",
    project_text: "",
    icon: null,
    ...patch,
  });
}

test("a pause with the same text writes nothing", () => {
  expect(noteSaveChanges(shot(), shot())).toBeNull();
});

test("an empty title stays the last saved one and the body still goes", () => {
  expect(noteSaveChanges(shot(), shot({ title: "   ", body: "текст" }))).toEqual({ body: "текст" });
});

test("a new title, icon and link are the only changes", () => {
  expect(noteSaveChanges(shot(), shot({
    title: "План",
    link_entry: "https://example.com/a",
    icon: "🔥",
  }))).toEqual({
    title: "План",
    links: ["https://example.com/a"],
    icon: "🔥",
  });
});
