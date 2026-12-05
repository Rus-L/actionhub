import { noteAncestors, noteTree } from "./noteTree";

test("notes nest under a parent and a missing parent stays at the root", () => {
  const tree = noteTree([
    { id: "child", title: "Дайвинг", parent_id: "root" },
    { id: "root", title: "Хобби", parent_id: null },
    { id: "leaf", title: "Египет", parent_id: "child" },
    { id: "loose", title: "Архив", parent_id: "gone" },
  ]);
  expect(tree.map((node) => node.note.id)).toEqual(["loose", "root"]);
  expect(tree[1].children.map((node) => node.note.id)).toEqual(["child"]);
  expect(tree[1].children[0].children.map((node) => node.note.id)).toEqual(["leaf"]);
});

test("the path to a nested note is its parents, nearest first", () => {
  const notes = [
    { id: "child", title: "Дайвинг", parent_id: "root" },
    { id: "root", title: "Хобби", parent_id: null },
    { id: "leaf", title: "Египет", parent_id: "child" },
  ];
  expect(noteAncestors(notes, "leaf")).toEqual(["child", "root"]);
  expect(noteAncestors(notes, "root")).toEqual([]);
});
