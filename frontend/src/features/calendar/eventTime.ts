export const DEFAULT_EVENT_MINUTES = 15;

const DAY = 24 * 60;

export function clockLabel(minutes: number): string {
  const wrapped = ((minutes % DAY) + DAY) % DAY;
  const hour = Math.floor(wrapped / 60);
  const minute = wrapped % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export function startMarks(): number[] {
  return Array.from({ length: (24 * 60) / 5 }, (_, index) => index * 5);
}

const LEADING_DURATIONS = [15, 30, 45, 60, 90, 120];

export function durationChoices(): number[] {
  const rest: number[] = [];
  for (let minutes = 15; minutes <= 8 * 60; minutes += 15) {
    if (!LEADING_DURATIONS.includes(minutes)) rest.push(minutes);
  }
  return [...LEADING_DURATIONS, ...rest];
}

export function durationFromEnd(start: number, end: number): number {
  if (end > start) return end - start;
  return end + DAY - start;
}

export function durationLength(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} ч ${String(rest).padStart(2, "0")} мин`;
}

export function durationFieldLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours}:${String(rest).padStart(2, "0")}`;
}

export function parseDuration(value: string): number | null {
  const trimmed = value.trim();
  if (/^\d{1,4}$/.test(trimmed)) {
    const minutes = Number(trimmed);
    if (minutes >= 1 && minutes <= DAY) return minutes;
    return null;
  }
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (mins > 59) return null;
  const total = hours * 60 + mins;
  if (total < 1 || total > DAY) return null;
  return total;
}

export function endOnDay(startDay: string, start: number, endDay: string, end: number): number {
  const [startYear, startMonth, startDate] = startDay.split("-").map(Number);
  const [endYear, endMonth, endDate] = endDay.split("-").map(Number);
  const from = Date.UTC(startYear, startMonth - 1, startDate) / 60000 + start;
  const to = Date.UTC(endYear, endMonth - 1, endDate) / 60000 + end;
  return start + (to - from);
}
