import { repeatRule, repeatSummary } from "./repeat";

test("a repeat row reads the rule in one line", () => {
  expect(repeatSummary(null)).toBe("");
  expect(repeatSummary("FREQ=DAILY;BYHOUR=9;BYMINUTE=0")).toBe("Ежедневно");
  expect(repeatSummary("FREQ=WEEKLY;BYDAY=TU;BYHOUR=9;BYMINUTE=0")).toBe("Вт");
  expect(repeatSummary("FREQ=WEEKLY;BYDAY=WE,MO;BYHOUR=10;BYMINUTE=0", "many")).toBe("Пн, Ср");
  expect(repeatSummary("FREQ=MONTHLY;BYMONTHDAY=15;BYHOUR=9;BYMINUTE=0")).toBe("15 числа");
  expect(repeatSummary("FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=14;BYHOUR=9;BYMINUTE=0")).toBe("14 ноября");
});

test("a weekly rule keeps the days in week order", () => {
  const rule = repeatRule({ freq: "WEEKLY", day: "SU", days: ["SU", "MO"], month: "1", monthDay: "1", time: "10:30" });
  expect(rule).toBe("FREQ=WEEKLY;BYDAY=MO,SU;BYHOUR=10;BYMINUTE=30");
  expect(repeatSummary(rule, "many")).toBe("Пн, Вс");
  expect(repeatSummary(rule, "many", "task", 7)).toBe("Вс, Пн");
  expect(repeatSummary(rule, "many", "event", 7)).toBe("Вс, Пн");
});

test("an event repeat hides none and names the weekday only", () => {
  expect(repeatSummary(null, "many", "event")).toBe("");
  expect(repeatSummary("FREQ=DAILY;BYHOUR=9;BYMINUTE=0", "many", "event")).toBe("Ежедневно");
  expect(repeatSummary("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0", "many", "event")).toBe("Каждый рабочий день");
  expect(repeatSummary("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=10;BYMINUTE=0", "many", "event")).toBe("Каждый рабочий день");
  expect(repeatSummary("FREQ=WEEKLY;BYDAY=WE,MO;BYHOUR=10;BYMINUTE=0", "many", "event")).toBe("Пн, Ср");
  expect(repeatSummary("FREQ=MONTHLY;BYMONTHDAY=15;BYHOUR=9;BYMINUTE=0", "many", "event")).toBe("15 числа");
  expect(repeatSummary("FREQ=MONTHLY;BYDAY=1TU;BYHOUR=10;BYMINUTE=30", "many", "event")).toBe("первый вторник");
  expect(repeatSummary("FREQ=MONTHLY;BYDAY=3TU;BYHOUR=10;BYMINUTE=30", "many", "event")).toBe("третий вторник");
  expect(repeatSummary("FREQ=MONTHLY;BYDAY=4TU;BYHOUR=10;BYMINUTE=30", "many", "event")).toBe("четвёртый вторник");
  expect(repeatSummary("FREQ=MONTHLY;BYDAY=-1FR;BYHOUR=10;BYMINUTE=0", "many", "event")).toBe("последняя пятница");
  expect(repeatSummary("FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=14;BYHOUR=9;BYMINUTE=0", "many", "event")).toBe("14 ноября");
});

test("workdays stay a daily rule for monday through friday", () => {
  const rule = repeatRule({ freq: "WEEKDAYS", day: "MO", days: ["MO", "TU", "WE", "TH", "FR"], month: "1", monthDay: "1", time: "09:00" });
  expect(rule).toBe("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0");
  expect(repeatSummary(rule, "many", "event")).toBe("Каждый рабочий день");
});

test("a yearly rule keeps the start date", () => {
  const rule = repeatRule({ freq: "YEARLY", day: "MO", days: ["MO"], month: "11", monthDay: "14", time: "09:00" });
  expect(rule).toBe("FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=14;BYHOUR=9;BYMINUTE=0");
});
