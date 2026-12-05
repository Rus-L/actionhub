import { meetingLinks } from "./meetings";

test("each meeting link is its own button and a repeat is one button", () => {
  const jazz = "https://salutejazz.ru/calls/1";
  const zoom = "https://zoom.us/j/42";
  expect(meetingLinks(`План ${jazz} ${jazz}`, zoom, jazz)).toEqual([
    { url: jazz, kind: "salutejazz" },
    { url: zoom, kind: "zoom" },
  ]);
});

test("an ordinary address is not a join button", () => {
  expect(meetingLinks("https://example.com/meet", "https://zoom.us.evil/j/1")).toEqual([]);
});

test("only a zoom conference is collected", () => {
  const join = "https://us02web.zoom.us/j/85234567890?pwd=abc";
  const room = "https://zoom.us/my/jane.doe";
  expect(
    meetingLinks(
      `Созвон ${join}. Комната ${room}.`,
      "https://zoom.us/download https://zoom.us/pricing https://zoom.us/rec/share/abc",
      "https://support.zoom.us/hc/en-us",
    ),
  ).toEqual([
    { url: join, kind: "zoom" },
    { url: room, kind: "zoom" },
  ]);
});

test("a zoom notes join is dropped when a plain conference link exists", () => {
  const plain = "https://us06web.zoom.us/j/81607558548?pwd=abc";
  const notes = `${plain}&mynotes=on`;
  const text = `Присоединиться к конференции Zoom\n${plain}\nПодключиться (с заметками)\n${notes}`;
  expect(meetingLinks(text)).toEqual([{ url: plain, kind: "zoom" }]);
  expect(meetingLinks(notes)).toEqual([{ url: notes, kind: "zoom" }]);
});
