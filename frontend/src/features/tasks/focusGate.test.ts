import { resetTaskFocus, takeTaskFocus, taskFocusSeen } from "./focusGate";

beforeEach(() => resetTaskFocus());

test("a fresh click opens the card", () => {
  expect(taskFocusSeen(1)).toBe(false);
});

test("switching Сегодня and Задачи does not open the card again", () => {
  takeTaskFocus(4);
  expect(taskFocusSeen(4)).toBe(true);
});

test("the next click still opens the card", () => {
  takeTaskFocus(4);
  expect(taskFocusSeen(5)).toBe(false);
  takeTaskFocus(5);
  expect(taskFocusSeen(5)).toBe(true);
});
