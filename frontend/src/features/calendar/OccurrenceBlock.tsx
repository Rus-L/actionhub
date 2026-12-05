import type { ReactNode } from "react";

import type { MeetingLink } from "../../shared/meetings";
import { deadlineWhen } from "../tasks/taskFace";
import type { LabelTone } from "../work/labelColor";
import { gridClickSuppressed, useOccurrenceDrag } from "./drag";
import { ContinueMark, EventGridBody, GRID, GRID_RADIUS, type GridTone } from "./gridFace";

export function OccurrenceBlock({
  taskId,
  original,
  title,
  detail,
  start,
  tone,
  fontSize,
  lane,
  lanes,
  top,
  height,
  continues,
  marks,
  struck,
  mark,
  minutes,
  deadline,
  today,
  noted = false,
  labels = [],
  onRemoveLabel,
  onOpen,
  children,
}: {
  taskId: string;
  original: string;
  title: string;
  detail: string | null;
  start: string;
  tone: GridTone;
  fontSize: number;
  lane: number;
  lanes: number;
  top: number;
  height: number;
  continues: boolean;
  marks?: MeetingLink[];
  struck?: boolean;
  mark?: string;
  minutes: number;
  deadline: string | null;
  today: string;
  noted?: boolean;
  labels?: readonly LabelTone[];
  onRemoveLabel?: (label: LabelTone) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
  children?: ReactNode;
}) {
  const { setNodeRef, listeners } = useOccurrenceDrag(taskId, original, title, tone.fill, tone.border, minutes);
  return (
    <div
      ref={setNodeRef}
      data-editor-anchor="record"
      data-task-id={taskId}
      data-note-drop={taskId}
      data-note-kind="task"
      data-original={original}
      role="button"
      aria-label={`${title}, повтор задачи`}
      {...listeners}
      onClick={(event) => {
        if (gridClickSuppressed()) return;
        onOpen(taskId, event.currentTarget);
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
      <EventGridBody title={title} detail={detail} start={start} tone={tone} fontSize={fontSize} marks={marks} struck={struck} mark={mark} minutes={minutes} blockHeight={height} when={deadlineWhen(deadline, today, tone.field === GRID.dark.field, struck ? tone.title : undefined)} noted={noted} labels={labels} onRemoveLabel={onRemoveLabel} />
      {children}
      {continues ? <ContinueMark tone={tone} /> : null}
    </div>
  );
}
