import type { Occurrence } from "../../api/work";

/** A generated start that already has a stored block of the same task is that block. */
export function occurrencesBesidesBlocks(
  blocks: { task_id: string; starts_at: string }[],
  rows: Occurrence[],
): Occurrence[] {
  const placed = new Set(blocks.map((block) => `${block.task_id}:${Date.parse(block.starts_at)}`));
  return rows.filter((row) => !placed.has(`${row.task_id}:${Date.parse(row.starts_at)}`));
}
