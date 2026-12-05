import { descriptionLinks } from "../../shared/links";

const LINK =
  /\[\[([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})#\^([a-z0-9]{6})\|([^\]\n]+)\]\]/g;

export type FragmentMark = {
  start: number;
  end: number;
  taskId: string;
  blockId: string;
};

export function blockId(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function taskLink(taskId: string, block: string, alias: string): string {
  const phrase = alias.replaceAll("[", "").replaceAll("]", "").replaceAll("\n", " ").trim();
  return `[[${taskId}#^${block}|${phrase}]]`;
}

export function reveal(stored: string): { text: string; marks: FragmentMark[] } {
  const marks: FragmentMark[] = [];
  let text = "";
  let cursor = 0;
  for (const match of stored.matchAll(LINK)) {
    const index = match.index ?? 0;
    text += stored.slice(cursor, index);
    const alias = match[3] ?? "";
    marks.push({
      start: text.length,
      end: text.length + alias.length,
      taskId: (match[1] ?? "").toLowerCase(),
      blockId: match[2] ?? "",
    });
    text += alias;
    cursor = index + match[0].length;
  }
  text += stored.slice(cursor);
  return { text, marks };
}

export function reconcile(stored: string, visible: string): string {
  const shown = reveal(stored);
  if (shown.text === visible) return stored;
  let out = "";
  let from = 0;
  let search = 0;
  for (const mark of shown.marks) {
    const alias = shown.text.slice(mark.start, mark.end);
    if (!alias) continue;
    const at = visible.indexOf(alias, search);
    if (at < 0) continue;
    out += visible.slice(from, at);
    out += taskLink(mark.taskId, mark.blockId, alias);
    from = at + alias.length;
    search = from;
  }
  out += visible.slice(from);
  return out;
}

export function linkSpan(stored: string, start: number, end: number, taskId: string, block: string): string {
  if (end <= start) return stored;
  const shown = reveal(stored);
  const alias = shown.text.slice(start, end);
  if (!alias.trim()) return stored;
  if (shown.marks.some((mark) => mark.start < end && mark.end > start)) return stored;
  let visible = 0;
  let cursor = 0;
  let from = -1;
  let to = -1;
  const pattern = new RegExp(LINK.source, "g");
  for (const match of stored.matchAll(pattern)) {
    const index = match.index ?? 0;
    const plain = stored.slice(cursor, index);
    if (from < 0 && visible + plain.length >= start) from = index - plain.length + (start - visible);
    visible += plain.length;
    if (from >= 0 && to < 0 && visible >= end) {
      to = index - (visible - end);
      break;
    }
    const aliasLength = (match[3] ?? "").length;
    visible += aliasLength;
    cursor = index + match[0].length;
    if (from >= 0 && to < 0 && visible >= end) {
      to = cursor - (visible - end);
      break;
    }
  }
  if (from < 0) from = stored.length - (shown.text.length - start);
  if (to < 0) to = stored.length - (shown.text.length - end);
  if (from < 0 || to < from) return stored;
  return stored.slice(0, from) + taskLink(taskId, block, alias) + stored.slice(to);
}

export function wikiAt(text: string, caret: number): { start: number; query: string } | null {
  const head = text.slice(0, Math.max(0, Math.min(caret, text.length)));
  const at = head.lastIndexOf("[[");
  if (at < 0) return null;
  const query = head.slice(at + 2);
  if (query.includes("\n") || query.includes("]") || query.includes("[")) return null;
  return { start: at, query };
}

export function applyWiki(
  stored: string,
  alias: string,
  taskId: string,
  block: string,
  place?: { start: number; query: string },
): string {
  const visible = reveal(stored).text;
  const open = place ?? wikiAt(visible, visible.length);
  if (!open || !alias.trim()) return stored;
  const next = `${visible.slice(0, open.start)}${alias}${visible.slice(open.start + 2 + open.query.length)}`;
  return linkSpan(reconcile(stored, next), open.start, open.start + alias.length, taskId, block);
}

export type BodyLink =
  | { kind: "url"; url: string }
  | { kind: "task"; taskId: string; title: string };

export function bodyLinks(stored: string): BodyLink[] {
  const shown = reveal(stored);
  const found: { at: number; link: BodyLink }[] = [];
  const seenUrl = new Set<string>();
  let search = 0;
  for (const part of descriptionLinks(shown.text)) {
    if (part.kind !== "link") continue;
    const at = shown.text.indexOf(part.url, search);
    if (at < 0) continue;
    search = at + part.url.length;
    if (seenUrl.has(part.url)) continue;
    seenUrl.add(part.url);
    found.push({ at, link: { kind: "url", url: part.url } });
  }
  const seenTask = new Set<string>();
  for (const mark of shown.marks) {
    if (seenTask.has(mark.taskId)) continue;
    seenTask.add(mark.taskId);
    const title = shown.text.slice(mark.start, mark.end).trim() || "Задача";
    found.push({ at: mark.start, link: { kind: "task", taskId: mark.taskId, title } });
  }
  found.sort((left, right) => left.at - right.at);
  return found.map((item) => item.link);
}

export function dropUrl(stored: string, url: string): string {
  const shown = reveal(stored);
  if (!url || !shown.text.includes(url)) return stored;
  return reconcile(stored, shown.text.split(url).join(""));
}

export function unlinkTask(stored: string, taskId: string): string {
  const id = taskId.toLowerCase();
  return stored.replace(new RegExp(LINK.source, "g"), (whole, task, _block, alias) =>
    String(task).toLowerCase() === id ? String(alias) : whole,
  );
}
