export type EditorAnchor = {
  left: number;
  top: number;
  width: number;
  height: number;
  kind: "add" | "record";
};

export function placedAnchor(
  node: { isConnected: boolean; dataset: { editorAnchor?: string } },
  rect: { left: number; top: number; width: number; height: number },
): EditorAnchor | null {
  if (!node.isConnected || rect.width < 1 || rect.height < 1) return null;
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    kind: node.dataset.editorAnchor === "add" ? "add" : "record",
  };
}

export type EditorPlacement = {
  left: number;
  top: number;
  width: number;
  height: number;
  arrowSide: "left" | "right" | "top" | "bottom";
  arrow: number;
};

const MARGIN = 12;
const GAP = 10;
const PREFERRED_WIDTH = 448;
const RADIUS = 8;
const ARROW_HALF = 9;

function clamp(value: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function arrowCenter(value: number, size: number) {
  return clamp(value, RADIUS + ARROW_HALF, Math.max(RADIUS + ARROW_HALF, size - RADIUS - ARROW_HALF));
}

const MIN_WIDTH = 280;
const MIN_HEIGHT = 160;

export function fitCard(
  anchor: EditorAnchor,
  current: EditorPlacement,
  width: number,
  height: number,
  viewport: { width: number; height: number },
): EditorPlacement {
  const maxWidth = Math.max(MIN_WIDTH, viewport.width - MARGIN * 2);
  const maxHeight = Math.max(MIN_HEIGHT, viewport.height - MARGIN * 2);
  const nextWidth = clamp(width, Math.min(MIN_WIDTH, maxWidth), maxWidth);
  const nextHeight = clamp(height, Math.min(MIN_HEIGHT, maxHeight), maxHeight);
  const left = clamp(current.left, MARGIN, Math.max(MARGIN, viewport.width - MARGIN - nextWidth));
  const top = clamp(current.top, MARGIN, Math.max(MARGIN, viewport.height - MARGIN - nextHeight));
  const midY = anchor.top + anchor.height / 2;
  const midX = anchor.left + anchor.width / 2;
  const arrow = current.arrowSide === "left" || current.arrowSide === "right"
    ? arrowCenter(midY - top, nextHeight)
    : arrowCenter(midX - left, nextWidth);
  return { left, top, width: nextWidth, height: nextHeight, arrowSide: current.arrowSide, arrow };
}

export function placeEditor(
  anchor: EditorAnchor,
  cardHeight: number,
  viewport: { width: number; height: number },
  preferredWidth = PREFERRED_WIDTH,
): EditorPlacement {
  const right = anchor.left + anchor.width;
  const midY = anchor.top + anchor.height / 2;
  const compact = preferredWidth < PREFERRED_WIDTH;
  const need = compact ? preferredWidth : 280;

  if (anchor.kind === "add") {
    const left = clamp(anchor.left - 4, MARGIN, Math.max(MARGIN, viewport.width - MARGIN - 160));
    const width = Math.min(PREFERRED_WIDTH, viewport.width - left - MARGIN);
    return placeVertical(anchor, cardHeight, viewport.height, left, width);
  }

  const spaceRight = viewport.width - right - MARGIN;
  if (spaceRight >= need) {
    const left = right + GAP;
    const width = compact
      ? Math.min(preferredWidth, viewport.width - left - MARGIN)
      : Math.min(PREFERRED_WIDTH, Math.max(280, viewport.width - left - MARGIN));
    const height = Math.min(cardHeight, viewport.height - MARGIN * 2);
    const top = clamp(anchor.top, MARGIN, Math.max(MARGIN, viewport.height - MARGIN - height));
    return { left, top, width, height, arrowSide: "left", arrow: arrowCenter(midY - top, height) };
  }

  const roomLeft = anchor.left - GAP - MARGIN;
  if (roomLeft >= need) {
    const width = Math.min(preferredWidth, roomLeft);
    const left = anchor.left - GAP - width;
    const height = Math.min(cardHeight, viewport.height - MARGIN * 2);
    const top = clamp(anchor.top, MARGIN, Math.max(MARGIN, viewport.height - MARGIN - height));
    return { left, top, width, height, arrowSide: "right", arrow: arrowCenter(midY - top, height) };
  }

  const width = Math.min(preferredWidth, viewport.width - MARGIN * 2);
  const left = compact
    ? clamp(anchor.left, MARGIN, Math.max(MARGIN, viewport.width - MARGIN - width))
    : MARGIN;
  return placeVertical(anchor, cardHeight, viewport.height, left, width);
}

function placeVertical(
  anchor: EditorAnchor,
  cardHeight: number,
  viewportHeight: number,
  left: number,
  width: number,
): EditorPlacement {
  const bottom = anchor.top + anchor.height;
  const midX = anchor.left + anchor.width / 2;
  const limit = viewportHeight - MARGIN;
  const room = Math.max(0, limit - MARGIN);
  const spaceBelow = limit - bottom - GAP;
  const spaceAbove = anchor.top - GAP - MARGIN;
  const arrow = arrowCenter(midX - left, width);
  if (cardHeight <= room && spaceBelow >= cardHeight) {
    return { left, top: bottom + GAP, width, height: cardHeight, arrowSide: "top", arrow };
  }
  if (cardHeight <= room && spaceAbove >= cardHeight) {
    return { left, top: anchor.top - GAP - cardHeight, width, height: cardHeight, arrowSide: "bottom", arrow };
  }
  if (cardHeight <= room) {
    const preferBelow = spaceBelow >= spaceAbove;
    const top = clamp(preferBelow ? bottom + GAP : anchor.top - GAP - cardHeight, MARGIN, Math.max(MARGIN, limit - cardHeight));
    return { left, top, width, height: cardHeight, arrowSide: preferBelow ? "top" : "bottom", arrow };
  }
  if (spaceBelow >= spaceAbove) {
    const top = bottom + GAP;
    return { left, top, width, height: Math.max(0, limit - top), arrowSide: "top", arrow };
  }
  const height = Math.max(0, spaceAbove);
  return { left, top: Math.max(MARGIN, anchor.top - GAP - height), width, height, arrowSide: "bottom", arrow };
}

const ARROW_DEPTH = 10;

export function editorOutline(width: number, height: number, side: EditorPlacement["arrowSide"], center: number) {
  const radius = RADIUS;
  const depth = ARROW_DEPTH;
  const half = ARROW_HALF;
  if (side === "left") {
    return [
      `M ${radius} 0`,
      `H ${width - radius}`,
      `Q ${width} 0 ${width} ${radius}`,
      `V ${height - radius}`,
      `Q ${width} ${height} ${width - radius} ${height}`,
      `H ${radius}`,
      `Q 0 ${height} 0 ${height - radius}`,
      `V ${center + half}`,
      `L ${-depth} ${center}`,
      `L 0 ${center - half}`,
      `V ${radius}`,
      `Q 0 0 ${radius} 0`,
      "Z",
    ].join(" ");
  }
  if (side === "right") {
    return [
      `M ${radius} 0`,
      `H ${width - radius}`,
      `Q ${width} 0 ${width} ${radius}`,
      `V ${center - half}`,
      `L ${width + depth} ${center}`,
      `L ${width} ${center + half}`,
      `V ${height - radius}`,
      `Q ${width} ${height} ${width - radius} ${height}`,
      `H ${radius}`,
      `Q 0 ${height} 0 ${height - radius}`,
      `V ${radius}`,
      `Q 0 0 ${radius} 0`,
      "Z",
    ].join(" ");
  }
  if (side === "top") {
    return [
      `M ${radius} 0`,
      `H ${center - half}`,
      `L ${center} ${-depth}`,
      `L ${center + half} 0`,
      `H ${width - radius}`,
      `Q ${width} 0 ${width} ${radius}`,
      `V ${height - radius}`,
      `Q ${width} ${height} ${width - radius} ${height}`,
      `H ${radius}`,
      `Q 0 ${height} 0 ${height - radius}`,
      `V ${radius}`,
      `Q 0 0 ${radius} 0`,
      "Z",
    ].join(" ");
  }
  return [
    `M ${radius} 0`,
    `H ${width - radius}`,
    `Q ${width} 0 ${width} ${radius}`,
    `V ${height - radius}`,
    `Q ${width} ${height} ${width - radius} ${height}`,
    `H ${center + half}`,
    `L ${center} ${height + depth}`,
    `L ${center - half} ${height}`,
    `H ${radius}`,
    `Q 0 ${height} 0 ${height - radius}`,
    `V ${radius}`,
    `Q 0 0 ${radius} 0`,
    "Z",
  ].join(" ");
}
