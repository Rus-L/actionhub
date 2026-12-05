import { blockLengthSize, minuteLabel, minuteOptions, minuteSteps, showsBlockLength } from "./minuteLabel";

test("durations stay in minutes through 55 and switch to hours after that", () => {
  expect(minuteLabel(5)).toBe("5 мин");
  expect(minuteLabel(55)).toBe("55 мин");
  expect(minuteLabel(60)).toBe("1 ч");
  expect(minuteLabel(65)).toBe("1 ч 5 мин");
  expect(minuteLabel(120)).toBe("2 ч");
  expect(minuteLabel(240)).toBe("4 ч");
  expect(minuteLabel(90)).toBe("1 ч 30 мин");
});

test("a block shows its length only when two lines fit", () => {
  const title = 12;
  expect(blockLengthSize(title)).toBe(9);
  expect(showsBlockLength(16, title)).toBe(false);
  expect(showsBlockLength(24, title)).toBe(false);
  expect(showsBlockLength(25, title)).toBe(true);
});

test("a five-minute list reaches the given maximum and keeps an off-step value", () => {
  expect(minuteSteps(15)).toEqual([5, 10, 15]);
  const labels = minuteOptions(60, 7).map((option) => option.label);
  expect(labels[0]).toBe("5 мин");
  expect(labels).toContain("7 мин");
  expect(labels.at(-1)).toBe("1 ч");
});
