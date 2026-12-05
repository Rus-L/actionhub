import type { CalendarEvent, Task, TaskBlock } from "../../api/work";
import { agendaForDays, agendaSpan, oneLine } from "./agendaRows";

const zone = "Europe/Moscow";

test("the list covers thirty days from the anchor", () => {
  const days = agendaSpan("2026-11-13");
  expect(days).toHaveLength(30);
  expect(days[0]).toBe("2026-11-13");
  expect(days[29]).toBe("2026-12-12");
});

test("a timed row shows the start, the end and one line of description", () => {
  const event: CalendarEvent = {
    id: "meet",
    title: "Стенд",
    description: "первая\nстрока\nвторая",
    siyuan_url: null,
    link: null,
    links: [],
    source: "local",
    starts_at: "2026-11-13T07:00:00.000Z",
    ends_at: "2026-11-13T08:30:00.000Z",
    join_links: [],
    project_id: null,
    project_title: null,
    rrule: null,
    first_on: null,
    buffer_before_minutes: null,
    buffer_after_minutes: null,
    route_points: [],
    transport: null,
    travel_minutes: null,
    travel_stale: false,
    location: null,
    attendees: null,
    organizer: null,
    response: null,
    label_ids: [],
  };
  const [first] = agendaForDays(["2026-11-13"], [event], [], [], zone);
  expect(first.rows).toEqual([
    expect.objectContaining({
      time: "10:00",
      end: "11:30",
      title: "Стенд",
      detail: "первая строка вторая",
    }),
  ]);
  expect(oneLine("а\n\nб")).toBe("а б");
});

test("each day in the window keeps its own heading even when it is empty", () => {
  const task: Task = {
    id: "later",
    title: "Срок",
    description: null,
    siyuan_url: null,
    links: [],
    project_id: null,
    project_title: null,
    label_ids: [],
    due_at: null,
    deadline: "2026-11-15T00:00:00.000Z",
    duration_minutes: null,
    priority: null,
    status: "todo",
    rrule: null,
    on_calendar: false,
  };
  const groups = agendaForDays(["2026-11-13", "2026-11-14", "2026-11-15"], [], [], [task], zone);
  expect(groups.map((group) => [group.day, group.rows.map((row) => row.title)])).toEqual([
    ["2026-11-13", []],
    ["2026-11-14", []],
    ["2026-11-15", ["Срок"]],
  ]);
  expect(groups[2].rows[0].time).toBeNull();
  expect(groups[2].rows[0].end).toBeNull();
});

test("a block shows its end, not the task duration", () => {
  const block: TaskBlock = {
    id: "block",
    task_id: "task",
    title: "Блок",
    description: null,
    status: "todo",
    priority: 1,
    duration_minutes: 90,
    starts_at: "2026-11-13T08:00:00.000Z",
    ends_at: "2026-11-13T08:30:00.000Z",
    buffer_before_minutes: null,
    buffer_after_minutes: null,
    route_points: [],
    transport: null,
    travel_minutes: null,
    travel_stale: false,
    deadline: null,
  };
  const [day] = agendaForDays(["2026-11-13"], [], [block], [], zone);
  expect(day.rows[0]).toEqual(expect.objectContaining({ time: "11:00", end: "11:30", title: "Блок" }));
});
