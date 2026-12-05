import { commitLinkEntry, descriptionLinks, linkChips, placeText, shortLink } from "./links";

test("a long host becomes six letters and three dots", () => {
  expect(shortLink("https://example.com/agenda")).toBe("exampl...");
  expect(shortLink("https://ya.ru/a")).toBe("ya.ru");
});

test("zoom and salutejazz stay icons and a pasted url joins the list", () => {
  const chips = linkChips({
    title: "Созвон https://zoom.us/j/1",
    description: "https://notes.example.com/block/1",
    links: ["https://salutejazz.ru/calls/room"],
    domain: "notes.example.com",
  });
  expect(chips.map((chip) => chip.kind)).toEqual(["salutejazz", "zoom", "text"]);
  expect(commitLinkEntry(["https://ya.ru"], "https://example.com/x")).toEqual({
    links: ["https://ya.ru", "https://example.com/x"],
    entry: "",
  });
});

test("every http address in a description is a link and the trailing dot stays text", () => {
  expect(descriptionLinks("См. https://example.com/a. и https://zoom.us/j/1")).toEqual([
    { kind: "text", text: "См. " },
    { kind: "link", text: "https://example.com/a", url: "https://example.com/a" },
    { kind: "text", text: ". и " },
    { kind: "link", text: "https://zoom.us/j/1", url: "https://zoom.us/j/1" },
  ]);
});

test("a meeting link in the exchange place becomes an icon and the room name stays", () => {
  const zoom = "https://zoom.us/j/42";
  const place = `Переговорная ${zoom}`;
  const chips = linkChips({ title: "Планёрка", description: "", links: [], place });
  expect(chips).toEqual([{ url: zoom, kind: "zoom", stored: false }]);
  expect(placeText(place, chips.map((chip) => chip.url))).toBe("Переговорная");
  expect(placeText(zoom, [zoom])).toBe("");
});

test("a zoom page that is not a conference stays out of the links field", () => {
  const chips = linkChips({
    title: "Клиент https://zoom.us/download",
    description: "https://zoom.us/pricing",
    links: [],
  });
  expect(chips).toEqual([]);
});
