import { lineBody, normalizeChecks } from "./checks";

export type TextPoint = { line: number; caret: number };

export function rowIndexAt(rects: { top: number; bottom: number }[], y: number): number {
  if (rects.length === 0) return 0;
  const inside = rects.findIndex((rect) => y >= rect.top && y <= rect.bottom);
  if (inside >= 0) return inside;
  if (y < rects[0].top) return 0;
  const last = rects.length - 1;
  if (y > rects[last].bottom) return last;
  let index = 0;
  let best = Number.POSITIVE_INFINITY;
  rects.forEach((rect, item) => {
    const dist = Math.abs(y - (rect.top + rect.bottom) / 2);
    if (dist < best) {
      best = dist;
      index = item;
    }
  });
  return index;
}

export function samePoint(left: TextPoint, right: TextPoint): boolean {
  return left.line === right.line && left.caret === right.caret;
}

export function orderedPoints(anchor: TextPoint, focus: TextPoint): [TextPoint, TextPoint] {
  if (anchor.line !== focus.line) return anchor.line < focus.line ? [anchor, focus] : [focus, anchor];
  return anchor.caret <= focus.caret ? [anchor, focus] : [focus, anchor];
}

export function lineCoverage(
  anchor: TextPoint,
  focus: TextPoint,
  line: number,
  bodyLength: number,
): { from: number; to: number; full: boolean } | null {
  const [start, end] = orderedPoints(anchor, focus);
  if (samePoint(start, end) || line < start.line || line > end.line) return null;
  const from = line === start.line ? start.caret : 0;
  const to = line === end.line ? end.caret : bodyLength;
  const full = (line > start.line && line < end.line) || (from === 0 && to === bodyLength);
  return { from, to, full };
}

function markLength(line: string): number {
  return line.length - lineBody(line).length;
}

export function selectionText(value: string, anchor: TextPoint, focus: TextPoint): string {
  const lines = value.split("\n");
  const [start, end] = orderedPoints(anchor, focus);
  const chunks: string[] = [];
  for (let index = start.line; index <= end.line; index += 1) {
    const line = lines[index] ?? "";
    const from = index === start.line && start.caret > 0 ? markLength(line) + start.caret : 0;
    const to = index === end.line ? markLength(line) + end.caret : line.length;
    chunks.push(line.slice(from, to));
  }
  return chunks.join("\n");
}

export function replaceSelection(
  value: string,
  anchor: TextPoint,
  focus: TextPoint,
  text: string,
): { value: string; line: number; caret: number } {
  const lines = value.split("\n");
  const [start, end] = orderedPoints(anchor, focus);
  const head = lines[start.line] ?? "";
  const tail = lines[end.line] ?? "";
  const headKeep = start.caret === 0 ? "" : head.slice(0, markLength(head) + start.caret);
  const tailKeep = tail.slice(markLength(tail) + end.caret);
  const inserted = normalizeChecks(text);
  const merged = headKeep + inserted + tailKeep;
  const next = [...lines.slice(0, start.line), ...merged.split("\n"), ...lines.slice(end.line + 1)];
  const placed = (headKeep + inserted).split("\n");
  const raw = placed[placed.length - 1] ?? "";
  return { value: next.join("\n"), line: start.line + placed.length - 1, caret: lineBody(raw).length };
}

export function stepHorizontal(lines: string[], point: TextPoint, direction: -1 | 1): TextPoint {
  const body = lineBody(lines[point.line] ?? "");
  if (direction < 0) {
    if (point.caret > 0) return { line: point.line, caret: point.caret - 1 };
    if (point.line === 0) return point;
    return { line: point.line - 1, caret: lineBody(lines[point.line - 1] ?? "").length };
  }
  if (point.caret < body.length) return { line: point.line, caret: point.caret + 1 };
  if (point.line >= lines.length - 1) return point;
  return { line: point.line + 1, caret: 0 };
}
