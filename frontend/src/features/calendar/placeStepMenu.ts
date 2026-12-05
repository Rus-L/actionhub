const GAP = 4;
const MARGIN = 12;
const MAX_HEIGHT = 240;

export function placeStepMenu(input: {
  fieldTop: number;
  fieldBottom: number;
  fieldLeft: number;
  menuWidth: number;
  viewportWidth: number;
  viewportHeight: number;
  preferredHeight?: number;
}): { top?: number; bottom?: number; left: number; maxHeight: number } {
  const spaceBelow = input.viewportHeight - input.fieldBottom - GAP - MARGIN;
  const spaceAbove = input.fieldTop - GAP - MARGIN;
  let left = input.fieldLeft;
  if (left + input.menuWidth > input.viewportWidth - MARGIN) {
    left = Math.max(MARGIN, input.viewportWidth - input.menuWidth - MARGIN);
  }
  const need = input.preferredHeight;
  const openBelow = need == null
    ? spaceBelow >= 120 || spaceBelow >= spaceAbove
    : spaceBelow >= need || (spaceAbove < need && spaceBelow >= spaceAbove);
  const room = Math.max(openBelow ? spaceBelow : spaceAbove, 0);
  if (openBelow) {
    return {
      top: input.fieldBottom + GAP,
      left,
      maxHeight: need == null ? Math.min(MAX_HEIGHT, room) : room,
    };
  }
  return {
    bottom: input.viewportHeight - input.fieldTop + GAP,
    left,
    maxHeight: need == null ? Math.min(MAX_HEIGHT, room) : room,
  };
}
