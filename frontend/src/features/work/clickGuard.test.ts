import { clickFromPress } from "./clickGuard";

function node(children: ReturnType<typeof node>[] = []) {
  return {
    children,
    contains(item: EventTarget) {
      return this.children.some((child) => child === item || child.contains(item));
    },
  };
}

test("a click counts when the press started on the same card", () => {
  const title = node();
  const card = node([title]);
  expect(clickFromPress(card, title)).toBe(true);
  expect(clickFromPress(title, card)).toBe(true);
});

test("a click after resizing the window does not belong to the card under the cursor", () => {
  const card = node();
  expect(clickFromPress(null, card)).toBe(false);
  expect(clickFromPress(node(), card)).toBe(false);
});
