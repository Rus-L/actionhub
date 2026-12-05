import type { Occurrence } from "../../api/work";

import { occurrencesBesidesBlocks } from "./seriesBlocks";

const start = "2026-12-06T14:00:00Z";

function occurrence(starts: string): Occurrence {
  return {
    task_id: "task",
    title: "Картриджи",
    description: null,
    status: "todo",
    priority: 3,
    duration_minutes: 30,
    original_starts_at: start,
    starts_at: starts,
    ends_at: "2026-12-06T14:30:00Z",
    deadline: null,
  };
}

test("a yearly hit on the stored block is not drawn again", () => {
  const rows = occurrencesBesidesBlocks([{ task_id: "task", starts_at: start }], [occurrence(start)]);
  expect(rows).toEqual([]);
});

test("next year's appearance stays when the block is only this year", () => {
  const next = "2027-12-06T14:00:00Z";
  const rows = occurrencesBesidesBlocks([{ task_id: "task", starts_at: start }], [occurrence(start), { ...occurrence(next), original_starts_at: next, starts_at: next }]);
  expect(rows.map((row) => row.starts_at)).toEqual([next]);
});

test("the same clock on another task stays", () => {
  const rows = occurrencesBesidesBlocks([{ task_id: "other", starts_at: start }], [occurrence(start)]);
  expect(rows).toHaveLength(1);
});
