export const CHECK_OPEN = "☐ ";
export const CHECK_DONE = "☑ ";

export function checkOf(line: string): "open" | "done" | null {
  if (line.startsWith(CHECK_DONE)) return "done";
  if (line.startsWith(CHECK_OPEN)) return "open";
  return null;
}

export function toggleCheck(value: string, lineIndex: number): string {
  const lines = value.split("\n");
  const line = lines[lineIndex];
  if (line === undefined) return value;
  const kind = checkOf(line);
  if (!kind) return value;
  const mark = kind === "done" ? CHECK_DONE : CHECK_OPEN;
  lines[lineIndex] = (kind === "done" ? CHECK_OPEN : CHECK_DONE) + line.slice(mark.length);
  return lines.join("\n");
}

export function insertCheck(value: string, caret: number): { value: string; caret: number } {
  const safe = Math.max(0, Math.min(caret, value.length));
  const start = safe === 0 ? 0 : value.lastIndexOf("\n", safe - 1) + 1;
  const breakAt = value.indexOf("\n", start);
  const end = breakAt === -1 ? value.length : breakAt;
  if (checkOf(value.slice(start, end))) return { value, caret: safe };
  return {
    value: value.slice(0, start) + CHECK_OPEN + value.slice(start),
    caret: safe + CHECK_OPEN.length,
  };
}

export function lineBody(line: string): string {
  const kind = checkOf(line);
  if (!kind) return line;
  return line.slice((kind === "done" ? CHECK_DONE : CHECK_OPEN).length);
}

export function withMark(body: string, kind: "open" | "done" | null): string {
  if (kind === "done") return CHECK_DONE + body;
  if (kind === "open") return CHECK_OPEN + body;
  return body;
}

const CHECK_TRIGGER = "[] ";

export function normalizeChecks(text: string): string {
  return text
    .split("\n")
    .map((line) => (checkOf(line) || !line.startsWith(CHECK_TRIGGER) ? line : CHECK_OPEN + line.slice(CHECK_TRIGGER.length)))
    .join("\n");
}

export function replaceLineText(
  value: string,
  lineIndex: number,
  text: string,
  caret = text.length,
): { value: string; line: number; caret: number; place: boolean } {
  const lines = value.split("\n");
  const kind = checkOf(lines[lineIndex] ?? "");
  const parts = text.split("\n");
  let offset = 0;
  let place = parts.length > 1;
  const stored = parts.map((part, index) => {
    const local = Math.max(0, Math.min(caret - offset, part.length));
    offset += part.length + 1;
    const triggered = (index > 0 || !kind) && part.startsWith(CHECK_TRIGGER);
    if (!triggered) return { line: index === 0 ? withMark(part, kind) : part, caret: local };
    place = true;
    return { line: withMark(part.slice(CHECK_TRIGGER.length), "open"), caret: Math.max(0, local - CHECK_TRIGGER.length) };
  });
  lines.splice(lineIndex, 1, ...stored.map((item) => item.line));
  const last = stored[stored.length - 1] ?? { caret: 0 };
  return { value: lines.join("\n"), line: lineIndex + parts.length - 1, caret: last.caret, place };
}

export function breakLine(
  value: string,
  lineIndex: number,
  selectionStart: number,
  selectionEnd: number,
  plain: boolean,
): { value: string; line: number; caret: number } {
  const lines = value.split("\n");
  const current = lines[lineIndex] ?? "";
  const kind = checkOf(current);
  const body = lineBody(current);
  const at = Math.max(0, Math.min(selectionStart, body.length));
  const to = Math.max(at, Math.min(selectionEnd, body.length));
  const left = body.slice(0, at);
  const right = body.slice(to);
  const atEnd = at === to && at === body.length;
  if (!plain && kind && atEnd && body.length === 0) {
    lines[lineIndex] = "";
    return { value: lines.join("\n"), line: lineIndex, caret: 0 };
  }
  const second = !plain && kind && atEnd ? "open" : null;
  lines.splice(lineIndex, 1, withMark(left, kind), withMark(right, second));
  return { value: lines.join("\n"), line: lineIndex + 1, caret: 0 };
}

export function removeMarkOrMerge(
  value: string,
  lineIndex: number,
): { value: string; line: number; caret: number } | null {
  const lines = value.split("\n");
  const current = lines[lineIndex];
  if (current === undefined) return null;
  if (checkOf(current)) {
    lines[lineIndex] = lineBody(current);
    return { value: lines.join("\n"), line: lineIndex, caret: 0 };
  }
  if (lineIndex === 0) return null;
  const prev = lines[lineIndex - 1] ?? "";
  const prevBody = lineBody(prev);
  lines.splice(lineIndex - 1, 2, withMark(prevBody + lineBody(current), checkOf(prev)));
  return { value: lines.join("\n"), line: lineIndex - 1, caret: prevBody.length };
}

export function mergeForward(
  value: string,
  lineIndex: number,
): { value: string; line: number; caret: number } | null {
  const lines = value.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length - 1) return null;
  const current = lines[lineIndex] ?? "";
  const body = lineBody(current);
  lines.splice(lineIndex, 2, withMark(body + lineBody(lines[lineIndex + 1] ?? ""), checkOf(current)));
  return { value: lines.join("\n"), line: lineIndex, caret: body.length };
}

export function continueCheck(value: string, caret: number): { value: string; caret: number } | null {
  if (caret < 0 || caret > value.length) return null;
  const start = caret === 0 ? 0 : value.lastIndexOf("\n", caret - 1) + 1;
  const breakAt = value.indexOf("\n", start);
  const end = breakAt === -1 ? value.length : breakAt;
  const line = value.slice(start, end);
  if (caret !== end || !checkOf(line)) return null;
  if (lineBody(line).length === 0) return { value: value.slice(0, start) + value.slice(end), caret: start };
  const insert = `\n${CHECK_OPEN}`;
  return { value: value.slice(0, caret) + insert + value.slice(caret), caret: caret + insert.length };
}
