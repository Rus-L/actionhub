export const MINUTE_SPAN_MAX = 4 * 60;

export function blockLengthSize(titleSize: number): number {
  const timeSize = Math.max(10, titleSize - 2);
  return Math.max(9, timeSize - 1);
}

export function showsBlockLength(height: number, titleSize: number): boolean {
  return height >= 4 + titleSize + blockLengthSize(titleSize);
}

export function spanMinutes(start: string, end: string): number {
  return Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));
}

export function minuteLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return `${hours} ч`;
  return `${hours} ч ${rest} мин`;
}

export function minuteSteps(max: number, step = 5): number[] {
  const steps: number[] = [];
  for (let value = step; value <= max; value += step) steps.push(value);
  return steps;
}

export function minuteOptions(max: number, extra?: number | null): { value: string; label: string }[] {
  const values = new Set(minuteSteps(max));
  if (extra != null && extra >= 1 && extra <= max) values.add(extra);
  return [...values]
    .sort((left, right) => left - right)
    .map((value) => ({ value: String(value), label: minuteLabel(value) }));
}
