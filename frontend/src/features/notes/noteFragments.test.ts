import { applyWiki, bodyLinks, dropUrl, linkSpan, reconcile, reveal, unlinkTask, wikiAt } from "./noteFragments";

const task = "11111111-1111-1111-1111-111111111111";

test("фрагмент виден как обычная фраза и хранит ссылку", () => {
  const stored = `до [[${task}#^ab12cd|важная мысль]] после`;
  const shown = reveal(stored);
  expect(shown.text).toBe("до важная мысль после");
  expect(shown.marks).toEqual([{ start: 3, end: 15, taskId: task, blockId: "ab12cd" }]);
  expect(reveal(reconcile(stored, shown.text)).text).toBe(shown.text);
});

test("правка вокруг фразы ссылку сохраняет, правка самой фразы снимает", () => {
  const stored = `[[${task}#^ab12cd|мысль]]`;
  expect(reconcile(stored, "ещё мысль")).toContain(`#^ab12cd|мысль]]`);
  expect(reconcile(stored, "мысл")).toBe("мысл");
});

test("выделение становится ссылкой, набор [[ заменяется названием задачи", () => {
  const linked = linkSpan("см мысль тут", 3, 8, task, "ab12cd");
  expect(reveal(linked).text).toBe("см мысль тут");
  expect(linked).toContain(`[[${task}#^ab12cd|мысль]]`);
  const typed = applyWiki("[[черновик", "Черновик", task, "cd34ef");
  expect(reveal(typed).text).toBe("Черновик");
  expect(typed).toContain("#^cd34ef|Черновик]]");
});

test("подсказка [[ только у курсора в этой строке", () => {
  const text = "абзац\n[[дел";
  expect(wikiAt(text, text.length)).toEqual({ start: 6, query: "дел" });
  expect(wikiAt("[[дел\nдальше", "[[дел\nдальше".length)).toBeNull();
});

test("поле ссылок собирает адрес и фразу в порядке текста и без повторов", () => {
  const stored = `см https://example.com/a и [[${task}#^ab12cd|мысль]] потом https://example.com/a`;
  expect(bodyLinks(stored)).toEqual([
    { kind: "url", url: "https://example.com/a" },
    { kind: "task", taskId: task, title: "мысль" },
  ]);
});

test("крестик адреса стирает его из текста и оставляет фразу", () => {
  const stored = `до https://example.com/a [[${task}#^ab12cd|мысль]]`;
  const next = dropUrl(stored, "https://example.com/a");
  expect(reveal(next).text).toBe("до  мысль");
  expect(next).toContain(`[[${task}#^ab12cd|мысль]]`);
  expect(unlinkTask(next, task)).toBe("до  мысль");
});
