export function todayIso(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addMonths(iso: string, count: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + count, 1));
  const last = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = Math.min(day, last);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), clamped)).toISOString().slice(0, 10);
}

export function monthCells(iso: string, weekStart: number): string[] {
  const first = `${iso.slice(0, 7)}-01`;
  const start = startOfWeek(first, weekStart);
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export function formatMonth(iso: string): string {
  const [year, month] = iso.split("-").map(Number);
  const label = new Intl.DateTimeFormat("ru-RU", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
  return `${label} ${year}`;
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function startOfWeek(iso: string, weekStart: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const mondayIndex = (date.getUTCDay() + 6) % 7;
  const startIndex = weekStart === 7 ? 6 : weekStart - 1;
  return addDays(iso, -((mondayIndex - startIndex + 7) % 7));
}

export type TimeScale = "day" | "week" | "days7" | "fortnight";

export function gridDays(scale: TimeScale, anchor: string, weekStart: number): string[] {
  const origin = scale === "day" || scale === "days7" ? anchor : startOfWeek(anchor, weekStart);
  const count = scale === "day" ? 1 : scale === "fortnight" ? 14 : 7;
  return Array.from({ length: count }, (_, index) => addDays(origin, index));
}

export function zonedStamp(date: string, minutes: number, timeZone: string): string {
  const dayOffset = Math.floor(minutes / (24 * 60));
  const day = addDays(date, dayOffset);
  const rest = minutes - dayOffset * 24 * 60;
  const hour = Math.floor(rest / 60);
  const minute = rest % 60;
  const [year, month, dayNum] = day.split("-").map(Number);
  const want = Date.UTC(year, month - 1, dayNum, hour, minute);
  let utc = want;
  for (let step = 0; step < 4; step += 1) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(utc));
    const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
    const hourPart = pick("hour") === 24 ? 0 : pick("hour");
    const got = Date.UTC(pick("year"), pick("month") - 1, pick("day"), hourPart, pick("minute"));
    utc += want - got;
  }
  return new Date(utc).toISOString();
}

export function wallClock(iso: string, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = Number(pick("hour"));
  return {
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
    minutes: (hour === 24 ? 0 : hour) * 60 + Number(pick("minute")),
  };
}

export function minutesInZone(timeZone: string, now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return (hour === 24 ? 0 : hour) * 60 + minute;
}

export const VISIBLE_HOURS = 8;
export const MIN_HOUR_HEIGHT = 64;
export const QUARTER_LINE_HEIGHT = 96;

export function showQuarterLines(hourHeight: number): boolean {
  return hourHeight >= QUARTER_LINE_HEIGHT;
}

export function zoomedHourHeight(current: number, deltaY: number, viewport: number, deltaMode = 0): number {
  const max = Math.max(MIN_HOUR_HEIGHT, viewport);
  const notches = deltaMode === 1 ? deltaY : deltaMode === 2 ? deltaY * 16 : deltaY / 100;
  const next = current * Math.exp(-notches * 0.15);
  return Math.min(max, Math.max(MIN_HOUR_HEIGHT, next));
}

export function anchoredScroll(scrollTop: number, pointerY: number, oldHeight: number, newHeight: number): number {
  if (oldHeight <= 0) return Math.max(0, scrollTop);
  const contentY = scrollTop + pointerY;
  return Math.max(0, (contentY / oldHeight) * newHeight - pointerY);
}

export function spanOnDay(
  start: { date: string; minutes: number },
  end: { date: string; minutes: number },
  day: string,
): { start: number; end: number } | null {
  if (start.date > day || end.date < day) return null;
  if (end.date === day && end.minutes === 0 && start.date < day) return null;
  const from = start.date === day ? start.minutes : 0;
  const to = end.date === day ? end.minutes : 24 * 60;
  if (to <= from) return null;
  return { start: from, end: to };
}

export function continuesAfter(end: { date: string; minutes: number }, day: string): boolean {
  if (end.date <= day) return false;
  return !(end.date === addDays(day, 1) && end.minutes === 0);
}

export function slotMinutes(offsetY: number, hourHeight: number): number {
  if (!Number.isFinite(offsetY) || hourHeight <= 0) return 0;
  const raw = Math.floor(((offsetY / hourHeight) * 60) / 15) * 15;
  return Math.max(0, Math.min(23 * 60, raw));
}

export function blockSnapMinutes(pointerY: number, grabOffset: number, columnTop: number, hourHeight: number): number {
  return slotMinutes(pointerY - grabOffset - columnTop, hourHeight);
}

export function hourHeightFor(viewportHeight: number): number {
  if (viewportHeight <= 0) return MIN_HOUR_HEIGHT;
  return Math.max(MIN_HOUR_HEIGHT, viewportHeight / VISIBLE_HOURS);
}

export function scrollOffset(input: {
  viewportHeight: number;
  hourHeight: number;
  dayStartHour: number;
  nowMinutes: number;
}): number {
  const visible = input.viewportHeight / input.hourHeight;
  const nowHour = input.nowMinutes / 60;
  let start = input.dayStartHour;
  const inside = nowHour >= input.dayStartHour && nowHour <= input.dayStartHour + visible - 1;
  if (!inside) start = Math.max(0, nowHour - 1);
  const maxStart = Math.max(0, 24 - visible);
  return Math.min(start, maxStart) * input.hourHeight;
}

export function formatRange(start: string, end: string): string {
  const startYear = start.slice(0, 4);
  const endYear = end.slice(0, 4);
  if (startYear === endYear) return `${formatDay(start)} — ${formatDay(end)} ${endYear}`;
  return `${formatDay(start)} ${startYear} — ${formatDay(end)} ${endYear}`;
}

export function formatDay(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

const WEEKDAY = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];

const WEEKDAY_COLUMNS = [
  { value: 1, code: "MO", short: "пн", chip: "Пн" },
  { value: 2, code: "TU", short: "вт", chip: "Вт" },
  { value: 3, code: "WE", short: "ср", chip: "Ср" },
  { value: 4, code: "TH", short: "чт", chip: "Чт" },
  { value: 5, code: "FR", short: "пт", chip: "Пт" },
  { value: 6, code: "SA", short: "сб", chip: "Сб" },
  { value: 7, code: "SU", short: "вс", chip: "Вс" },
] as const;

export function orderedWeekdays(weekStart: number): readonly (typeof WEEKDAY_COLUMNS)[number][] {
  const start = weekStart >= 1 && weekStart <= 7 ? weekStart : 1;
  const index = WEEKDAY_COLUMNS.findIndex((day) => day.value === start);
  return [...WEEKDAY_COLUMNS.slice(index), ...WEEKDAY_COLUMNS.slice(0, index)];
}

export function leadingBlanks(year: number, month: number, weekStart: number): number {
  const mondayIndex = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const startIndex = weekStart === 7 ? 6 : Math.max(0, weekStart - 1);
  return (mondayIndex - startIndex + 7) % 7;
}

export function isWeekend(iso: string): boolean {
  const [year, month, day] = iso.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function outsideWork(
  iso: string,
  hour: number,
  start: number,
  end: number,
): { off: boolean; edge: boolean } {
  if (start >= end) return { off: false, edge: false };
  if (isWeekend(iso)) return { off: true, edge: false };
  return { off: hour < start || hour >= end, edge: hour === start || hour === end };
}

export function weekdayLabel(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const mondayIndex = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
  return WEEKDAY[mondayIndex];
}
