import { dockParent } from "./dock";

function box(connected: boolean) {
  return { isConnected: connected };
}

test("the panel stays on the visible slot while that slot is on the page", () => {
  const slot = box(true);
  const park = box(true);
  expect(dockParent(slot, park)).toBe(slot);
});

test("a section switch parks the panel instead of giving it a new container", () => {
  const park = box(true);
  expect(dockParent(null, park)).toBe(park);
  expect(dockParent(box(false), park)).toBe(park);
});
