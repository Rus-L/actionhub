import { iconChoices, isMaterialIcon } from "./noteIcons";

test("one search finds a material glyph and an emoji", () => {
  const idea = iconChoices("идея");
  expect(idea.material.map((item) => item.name)).toContain("lightbulb");
  expect(idea.emoji.map((item) => item.char)).toContain("💡");
});

test("the emoji catalog is large and searchable in russian", () => {
  const all = iconChoices("");
  expect(all.emoji.length).toBeGreaterThan(700);
  expect(new Set(all.emoji.map((item) => item.char)).size).toBe(all.emoji.length);
  expect(iconChoices("кошка").emoji.map((item) => item.char)).toContain("🐱");
});

test("a material name is a glyph and an emoji is not", () => {
  expect(isMaterialIcon("sticky_note_2")).toBe(true);
  expect(isMaterialIcon("🔥")).toBe(false);
});
