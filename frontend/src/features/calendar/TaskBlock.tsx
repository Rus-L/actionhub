import type { ReactNode } from "react";

import { priorityMark } from "../../theme/tokens";
import { taskDone, type TaskBlock } from "../../api/work";
import type { MeetingLink } from "../../shared/meetings";
import { deadlineWhen } from "../tasks/taskFace";
import type { LabelTone } from "../work/labelColor";
import { gridClickSuppressed, useBlockDrag } from "./drag";
import { ContinueMark, EventGridBody, GRID, GRID_RADIUS, type GridTone } from "./gridFace";
import { spanMinutes } from "./minuteLabel";

export function TaskBlockView({
  block,
  tone,
  start,
  fontSize,
  lane,
  lanes,
  top,
  height,
  continues,
  marks,
  deadline,
  today,
  labels = [],
  onRemoveLabel,
  onOpen,
  children,
}: {
  block: TaskBlock;
  tone: GridTone;
  start: string;
  fontSize: number;
  lane: number;
  lanes: number;
  top: number;
  height: number;
  continues: boolean;
  marks?: MeetingLink[];
  deadline: string | null;
  today: string;
  labels?: readonly LabelTone[];
  onRemoveLabel?: (label: LabelTone) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
  children?: ReactNode;
}) {
  const done = taskDone(block.status);
  const { setNodeRef, listeners } = useBlockDrag(block.id, block.title, tone.fill, tone.border, spanMinutes(block.starts_at, block.ends_at));
  return (
    <div
      ref={setNodeRef}
      data-editor-anchor="record"
      data-task-id={block.task_id}
      data-note-drop={block.task_id}
      data-note-kind="task"
      role="button"
      aria-label={`${block.title}, задача`}
      {...listeners}
      onClick={(event) => {
        if (gridClickSuppressed()) return;
        onOpen(block.task_id, event.currentTarget);
      }}
      style={{
        position: "absolute",
        top,
        height,
        left: `calc(${lane * (100 / lanes)}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        zIndex: 2,
        boxSizing: "border-box",
        overflow: continues ? "visible" : "hidden",
        borderRadius: GRID_RADIUS,
        background: tone.fill,
        border: `1px solid ${tone.border}`,
        display: "flex",
        alignItems: "flex-start",
      }}
    >
      <EventGridBody
        title={block.title}
        detail={block.description}
        start={start}
        tone={tone}
        fontSize={fontSize}
        mark={priorityMark[block.priority ?? 3]}
        struck={done}
        marks={marks}
        noted={(block.notes ?? []).length > 0}
        minutes={spanMinutes(block.starts_at, block.ends_at)}
        blockHeight={height}
        when={deadlineWhen(deadline, today, tone.field === GRID.dark.field, done ? tone.title : undefined)}
        labels={labels}
        onRemoveLabel={onRemoveLabel}
      />
      {children}
      {continues ? <ContinueMark tone={tone} /> : null}
    </div>
  );
}
