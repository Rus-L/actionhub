import { orderedWeekdays } from "../../shared/week";

export type RepeatParts = {
  freq: "" | "DAILY" | "WEEKDAYS" | "WEEKLY" | "MONTHLY" | "YEARLY";
  day: string;
  days: string[];
  month: string;
  monthDay: string;
  time: string;
};

const DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
const WORKDAYS = ["MO", "TU", "WE", "TH", "FR"] as const;

export const WEEKDAYS = [
  { value: "MO", label: "каждый понедельник" },
  { value: "TU", label: "каждый вторник" },
  { value: "WE", label: "каждую среду" },
  { value: "TH", label: "каждый четверг" },
  { value: "FR", label: "каждую пятницу" },
  { value: "SA", label: "каждую субботу" },
  { value: "SU", label: "каждое воскресенье" },
];

const WEEKDAY_BY_UTC = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function weekdayCode(isoDate: string): string {
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return WEEKDAY_BY_UTC[day] ?? "MO";
}

export function parseRepeat(rule: string | null): RepeatParts {
  const empty: RepeatParts = { freq: "", day: "MO", days: ["MO"], month: "1", monthDay: "1", time: "09:00" };
  if (!rule) return empty;
  const parts = Object.fromEntries(rule.split(";").map((piece) => piece.split("=")));
  const freq = parts.FREQ;
  const hour = String(parts.BYHOUR ?? "9").padStart(2, "0");
  const minute = String(parts.BYMINUTE ?? "0").padStart(2, "0");
  const listed = String(parts.BYDAY ?? "")
    .split(",")
    .filter((day: string) => (DAYS as readonly string[]).includes(day));
  const ordered = DAYS.filter((day) => listed.includes(day));
  const workdays = freq === "DAILY" && ordered.length === WORKDAYS.length && WORKDAYS.every((day, index) => ordered[index] === day);
  const days = ordered.length ? ordered : ["MO"];
  let parsed: RepeatParts["freq"] = "";
  if (workdays) parsed = "WEEKDAYS";
  else if (freq === "DAILY" || freq === "WEEKLY" || freq === "MONTHLY" || freq === "YEARLY") parsed = freq;
  return {
    freq: parsed,
    day: days[0],
    days: workdays ? [...WORKDAYS] : days,
    month: String(Number(parts.BYMONTH ?? "1")),
    monthDay: String(Number(parts.BYMONTHDAY ?? "1")),
    time: `${hour}:${minute}`,
  };
}

const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

const NTH_WORD: Record<string, Record<string, string>> = {
  "1": { m: "первый", f: "первая", n: "первое" },
  "2": { m: "второй", f: "вторая", n: "второе" },
  "3": { m: "третий", f: "третья", n: "третье" },
  "4": { m: "четвёртый", f: "четвёртая", n: "четвёртое" },
  "-1": { m: "последний", f: "последняя", n: "последнее" },
};

const DAY_NAME: Record<string, [string, "m" | "f" | "n"]> = {
  MO: ["понедельник", "m"],
  TU: ["вторник", "m"],
  WE: ["среда", "f"],
  TH: ["четверг", "m"],
  FR: ["пятница", "f"],
  SA: ["суббота", "f"],
  SU: ["воскресенье", "n"],
};

function monthlyWeekday(rule: string | null): string | null {
  if (!rule || !/(?:^|;)FREQ=MONTHLY(?:;|$)/.test(rule)) return null;
  const found = rule.match(/(?:^|;)BYDAY=(-1|[1-4])(MO|TU|WE|TH|FR|SA|SU)(?:;|$)/);
  if (!found) return null;
  const word = NTH_WORD[found[1]];
  const day = DAY_NAME[found[2]];
  if (!word || !day) return null;
  return `${word[day[1]]} ${day[0]}`;
}

export function repeatSummary(rule: string | null, weekdays: "one" | "many" = "one", surface: "task" | "event" = "task", weekStart = 1): string {
  const nth = monthlyWeekday(rule);
  if (nth) return paced(nth, intervalOf(rule), "мес.");
  const parts = parseRepeat(rule);
  const interval = intervalOf(rule);
  if (parts.freq === "DAILY") return paced("Ежедневно", interval, "дн.");
  if (parts.freq === "WEEKDAYS") return "Каждый рабочий день";
  if (parts.freq === "WEEKLY") {
    if (interval === 1 && parts.days.length === WORKDAYS.length && WORKDAYS.every((day, index) => parts.days[index] === day)) {
      return "Каждый рабочий день";
    }
    const chosen = surface === "event" || weekdays === "many" ? parts.days : [parts.day];
    return paced(weekdayLabels(chosen, weekStart), interval, "нед.");
  }
  if (parts.freq === "MONTHLY") return paced(`${parts.monthDay} числа`, interval, "мес.");
  if (parts.freq === "YEARLY") {
    const month = MONTHS[Number(parts.month) - 1];
    const label = month ? `${Number(parts.monthDay)} ${month}` : String(Number(parts.monthDay));
    return paced(label, interval, "г.");
  }
  return "";
}

function intervalOf(rule: string | null): number {
  const found = rule?.match(/(?:^|;)INTERVAL=(\d+)/);
  const interval = found ? Number(found[1]) : 1;
  return Number.isFinite(interval) && interval > 0 ? interval : 1;
}

function paced(base: string, interval: number, unit: string): string {
  if (interval <= 1) return base;
  return `${base}, каждые ${interval} ${unit}`;
}

function weekdayLabels(codes: string[], weekStart: number): string {
  return orderedWeekdays(weekStart)
    .filter((day) => codes.includes(day.code))
    .map((day) => day.chip)
    .join(", ");
}

export function repeatRule(parts: RepeatParts): string | null {
  if (!parts.freq) return null;
  const [hour, minute] = parts.time.split(":");
  const clock = `BYHOUR=${Number(hour)};BYMINUTE=${Number(minute)}`;
  if (parts.freq === "DAILY") return `FREQ=DAILY;${clock}`;
  if (parts.freq === "WEEKDAYS") return `FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;${clock}`;
  if (parts.freq === "WEEKLY") {
    const chosen = parts.days.length ? parts.days : [parts.day];
    const days = DAYS.filter((day) => chosen.includes(day));
    return `FREQ=WEEKLY;BYDAY=${(days.length ? days : ["MO"]).join(",")};${clock}`;
  }
  if (parts.freq === "MONTHLY") {
    const day = Math.min(31, Math.max(1, Number(parts.monthDay) || 1));
    return `FREQ=MONTHLY;BYMONTHDAY=${day};${clock}`;
  }
  const month = Math.min(12, Math.max(1, Number(parts.month) || 1));
  const day = Math.min(31, Math.max(1, Number(parts.monthDay) || 1));
  return `FREQ=YEARLY;BYMONTH=${month};BYMONTHDAY=${day};${clock}`;
}
