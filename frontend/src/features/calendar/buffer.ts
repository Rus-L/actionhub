import { spanOnDay, wallClock } from "../../shared/week";
import { minuteLabel } from "./minuteLabel";

export const BUFFER_STEP = 5;
export const BUFFER_MAX = 4 * 60;

export function bufferSteps(): number[] {
  const steps: number[] = [];
  for (let value = BUFFER_STEP; value <= BUFFER_MAX; value += BUFFER_STEP) steps.push(value);
  return steps;
}

export function bufferCaption(before: number | null, after: number | null): string {
  const parts: string[] = [];
  if (before) parts.push(`${minuteLabel(before)} до`);
  if (after) parts.push(`${minuteLabel(after)} после`);
  return parts.join(", ");
}

export type BufferSpan = { key: string; start: number; end: number };

export function bufferSpans(
  day: string,
  timeZone: string,
  items: {
    key: string;
    startsAt: string;
    endsAt: string;
    before: number | null;
    after: number | null;
  }[],
): BufferSpan[] {
  const found: BufferSpan[] = [];
  for (const item of items) {
    if (!item.before && !item.after) continue;
    const padded = spanOnDay(
      wallClock(shift(item.startsAt, -(item.before ?? 0)), timeZone),
      wallClock(shift(item.endsAt, item.after ?? 0), timeZone),
      day,
    );
    const body = spanOnDay(wallClock(item.startsAt, timeZone), wallClock(item.endsAt, timeZone), day);
    if (!padded) continue;
    if (body && padded.start < body.start) found.push({ key: `${item.key}:before`, start: padded.start, end: body.start });
    if (body && padded.end > body.end) found.push({ key: `${item.key}:after`, start: body.end, end: padded.end });
    if (!body) found.push({ key: item.key, start: padded.start, end: padded.end });
  }
  return found;
}

export function overlaps(start: number, end: number, span: BufferSpan): boolean {
  return start < span.end && end > span.start;
}

export function paddedOnDay(
  day: string,
  timeZone: string,
  startsAt: string,
  endsAt: string,
  before: number | null,
  after: number | null,
): { start: number; end: number; visualStart: number | null; visualEnd: number | null } | null {
  const body = spanOnDay(wallClock(startsAt, timeZone), wallClock(endsAt, timeZone), day);
  const padded = spanOnDay(
    wallClock(shift(startsAt, -(before ?? 0)), timeZone),
    wallClock(shift(endsAt, after ?? 0), timeZone),
    day,
  );
  const span = padded ?? body;
  if (!span) return null;
  return { start: span.start, end: span.end, visualStart: body?.start ?? null, visualEnd: body?.end ?? null };
}

function shift(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString();
}
