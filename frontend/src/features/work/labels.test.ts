import { labelTokens, replaceToken, tokenAt } from "./labels";

test("spaces split labels and a repeated name is kept once", () => {
  expect(labelTokens(" дом  Работа дом ")).toEqual(["дом", "Работа"]);
});

test("the word at the cursor is the suggestion query", () => {
  expect(tokenAt("дом работа", 2).text).toBe("дом");
  expect(tokenAt("дом работа", 10).text).toBe("работа");
  expect(tokenAt("дом ", 4).text).toBe("");
});

test("picking a suggestion replaces the current word and leaves a space", () => {
  expect(replaceToken("до", 0, 2, "дом")).toEqual({ value: "дом ", cursor: 4 });
  expect(replaceToken("до работа", 0, 2, "дом").value).toBe("дом работа");
});
