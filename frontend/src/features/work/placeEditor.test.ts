import { editorOutline, fitCard, placedAnchor, placeEditor } from "./placeEditor";

const wide = { width: 1280, height: 800 };
const panelRight = 416;

describe("placeEditor", () => {
  it("opens a wide sheet under the add button and across the calendar", () => {
    const placed = placeEditor({ left: 160, top: 16, width: 32, height: 32, kind: "add" }, 420, wide);
    expect(placed.arrowSide).toBe("top");
    expect(placed.top).toBeGreaterThanOrEqual(16 + 32);
    expect(placed.height).toBe(420);
    expect(placed.width).toBeGreaterThan(360);
    expect(placed.left + placed.width).toBeGreaterThan(panelRight);
    expect(placed.left + placed.arrow).toBeCloseTo(176, 0);
  });

  it("opens beside a record without covering it", () => {
    const record = { left: 68, top: 300, width: 260, height: 40, kind: "record" as const };
    const placed = placeEditor(record, 420, wide);
    expect(placed.arrowSide).toBe("left");
    expect(placed.left).toBeGreaterThanOrEqual(record.left + record.width);
    expect(placed.width).toBeGreaterThan(360);
    expect(placed.left + placed.width).toBeGreaterThan(panelRight);
    expect(placed.height).toBe(420);
    expect(placed.top + placed.arrow).toBeCloseTo(320, 0);
  });

  it("keeps a bottom record's window next to that record", () => {
    const record = { left: 68, top: 740, width: 260, height: 40, kind: "record" as const };
    const placed = placeEditor(record, 420, wide);
    expect(placed.arrowSide).toBe("left");
    expect(placed.left).toBeGreaterThanOrEqual(record.left + record.width);
    expect(placed.top).toBeGreaterThan(200);
    expect(placed.top + placed.height).toBeLessThanOrEqual(wide.height - 12);
    expect(placed.top + placed.arrow).toBeCloseTo(760, 0);
  });

  it("keeps a short menu the width of its items", () => {
    const record = { left: 400, top: 200, width: 120, height: 40, kind: "record" as const };
    const placed = placeEditor(record, 72, wide, 220);
    expect(placed.width).toBe(220);
    expect(placed.arrowSide).toBe("left");
    expect(placed.left).toBeGreaterThanOrEqual(record.left + record.width);
    expect(placed.height).toBe(72);
  });

  it("opens to the left of a record on the right, with the arrow pointing right", () => {
    const record = { left: 980, top: 300, width: 180, height: 48, kind: "record" as const };
    const placed = placeEditor(record, 420, wide);
    expect(placed.arrowSide).toBe("right");
    expect(placed.left + placed.width).toBeLessThanOrEqual(record.left);
    expect(placed.left).toBeGreaterThanOrEqual(12);
    expect(placed.width).toBeGreaterThan(360);
    expect(placed.top + placed.arrow).toBeCloseTo(324, 0);
    const path = editorOutline(placed.width, placed.height, "right", placed.arrow);
    expect(path).toContain(`L ${placed.width + 10} ${placed.arrow}`);
    expect(path.endsWith("Z")).toBe(true);
  });

  it("opens the full window above a wide row when the bottom of the screen is too short", () => {
    const record = { left: 12, top: 640, width: 1000, height: 28, kind: "record" as const };
    const placed = placeEditor(record, 420, { width: 1280, height: 800 });
    expect(placed.arrowSide).toBe("bottom");
    expect(placed.height).toBe(420);
    expect(placed.top).toBeGreaterThanOrEqual(12);
    expect(placed.top + placed.height).toBeLessThanOrEqual(record.top);
  });

  it("moves above the row when a growing window no longer fits below it", () => {
    const record = { left: 12, top: 500, width: 1000, height: 28, kind: "record" as const };
    const viewport = { width: 1280, height: 800 };
    const short = placeEditor(record, 200, viewport);
    expect(short.arrowSide).toBe("top");
    expect(short.height).toBe(200);
    expect(short.top + short.height).toBeLessThanOrEqual(viewport.height - 12);
    const grown = placeEditor(record, 420, viewport);
    expect(grown.arrowSide).toBe("bottom");
    expect(grown.height).toBe(420);
    expect(grown.top).toBeGreaterThanOrEqual(12);
    expect(grown.top + grown.height).toBeLessThanOrEqual(record.top);
  });

  it("keeps the whole window on screen when it fits the screen but not entirely above or below the row", () => {
    const record = { left: 12, top: 380, width: 1000, height: 28, kind: "record" as const };
    const placed = placeEditor(record, 500, { width: 1280, height: 800 });
    expect(placed.height).toBe(500);
    expect(placed.top).toBeGreaterThanOrEqual(12);
    expect(placed.top + placed.height).toBeLessThanOrEqual(800 - 12);
  });

  it("keeps a window taller than the screen inside the roomier side", () => {
    const record = { left: 12, top: 500, width: 1000, height: 28, kind: "record" as const };
    const placed = placeEditor(record, 900, { width: 1280, height: 800 });
    expect(placed.arrowSide).toBe("bottom");
    expect(placed.height).toBeLessThan(900);
    expect(placed.top).toBeGreaterThanOrEqual(12);
    expect(placed.top + placed.height).toBeLessThanOrEqual(800 - 12);
    expect(placed.top + placed.height).toBeLessThanOrEqual(record.top);
  });

  it("opens above a record that sits at the bottom of a narrow screen", () => {
    const record = { left: 12, top: 700, width: 360, height: 40, kind: "record" as const };
    const placed = placeEditor(record, 420, { width: 400, height: 800 });
    expect(placed.arrowSide).toBe("bottom");
    expect(placed.top).toBeGreaterThan(12);
    expect(placed.top + placed.height).toBeLessThanOrEqual(record.top);
    expect(placed.width).toBeGreaterThan(300);
  });

  it("keeps the full height when the viewport can fit the form", () => {
    const placed = placeEditor({ left: 68, top: 80, width: 260, height: 40, kind: "record" }, 500, wide);
    expect(placed.height).toBe(500);
  });

  it("ignores a detached or empty record so the window is not sent to the corner", () => {
    const box = { left: 0, top: 0, width: 0, height: 0 };
    expect(placedAnchor({ isConnected: false, dataset: {} }, { left: 40, top: 80, width: 120, height: 32 })).toBeNull();
    expect(placedAnchor({ isConnected: true, dataset: {} }, box)).toBeNull();
    expect(placedAnchor({ isConnected: true, dataset: { editorAnchor: "record" } }, { left: 40, top: 80, width: 120, height: 32 })).toEqual({
      left: 40,
      top: 80,
      width: 120,
      height: 32,
      kind: "record",
    });
  });

  it("grows a card from its corner and keeps the arrow on the record", () => {
    const anchor = { left: 400, top: 200, width: 80, height: 40, kind: "record" as const };
    const current = { left: 490, top: 180, width: 448, height: 320, arrowSide: "left" as const, arrow: 40 };
    const grown = fitCard(anchor, current, 700, 500, wide);
    expect(grown.left).toBe(490);
    expect(grown.top).toBe(180);
    expect(grown.width).toBe(700);
    expect(grown.height).toBe(500);
    expect(grown.top + grown.arrow).toBeCloseTo(220, 0);
  });

  it("keeps a stretched card inside the window", () => {
    const anchor = { left: 900, top: 600, width: 40, height: 20, kind: "record" as const };
    const current = { left: 950, top: 580, width: 280, height: 160, arrowSide: "left" as const, arrow: 30 };
    const grown = fitCard(anchor, current, 900, 700, wide);
    expect(grown.left + grown.width).toBeLessThanOrEqual(wide.width - 12);
    expect(grown.top + grown.height).toBeLessThanOrEqual(wide.height - 12);
    expect(grown.top + grown.arrow).toBeCloseTo(610, 0);
  });

  it("stops a card from shrinking past its minimum", () => {
    const anchor = { left: 100, top: 100, width: 40, height: 20, kind: "record" as const };
    const current = { left: 150, top: 80, width: 448, height: 400, arrowSide: "left" as const, arrow: 30 };
    const shrunk = fitCard(anchor, current, 40, 40, wide);
    expect(shrunk.width).toBe(280);
    expect(shrunk.height).toBe(160);
  });

  it("draws the arrow as one closed contour", () => {
    const path = editorOutline(640, 420, "left", 80);
    expect(path.endsWith("Z")).toBe(true);
    expect(path).toContain("L -10 80");
    expect(path.match(/M /g)).toHaveLength(1);
  });
});
