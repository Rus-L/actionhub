import { Fragment, useLayoutEffect, useRef } from "react";

import type { CalendarEvent, Task, TaskBlock } from "../../api/work";
import { formatDay, weekdayLabel } from "../../shared/week";
import { priorityMark } from "../../theme/tokens";
import { dismissPopup } from "../work/popup";
import { agendaForDays, type AgendaRow } from "./agendaRows";
import { eventTone, type GridTone } from "./gridFace";
import { RitualButton } from "./RitualDay";

const NOW = "#C62828";

export function AgendaView({
  days,
  today,
  events,
  blocks,
  tasks,
  timeZone,
  tone,
  fontSize,
  onOpenEvent,
  onOpenTask,
  onRitual,
}: {
  days: string[];
  today: string;
  events: CalendarEvent[];
  blocks: TaskBlock[];
  tasks: Task[];
  timeZone: string;
  tone: GridTone;
  fontSize: number;
  onOpenEvent: (event: CalendarEvent, node: HTMLElement) => void;
  onOpenTask: (taskId: string, node: HTMLElement, blockId: string | null) => void;
  onRitual: () => void;
}) {
  const groups = agendaForDays(days, events, blocks, tasks, timeZone);
  const timeSize = Math.max(10, fontSize - 2);
  const rowHeight = fontSize + 4;
  const grid = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const timeStyle = clockStyle(timeSize);
  useLayoutEffect(() => {
    const apply = () => {
      const sample = probe.current;
      const node = grid.current;
      if (!sample || !node) return;
      const width = Math.ceil(sample.getBoundingClientRect().width);
      if (width < 1) return;
      node.style.gridTemplateColumns = agendaColumns(width);
    };
    apply();
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) apply();
    });
    return () => {
      live = false;
    };
  }, [timeSize]);
  return (
    <div
      style={{ height: "100%", minHeight: 0, overflow: "auto", padding: "0 8px 8px", background: tone.field }}
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest("[data-editor-anchor], button, a, input, textarea, select")) return;
        void dismissPopup();
      }}
    >
      <span ref={probe} aria-hidden style={{ position: "absolute", visibility: "hidden", pointerEvents: "none", ...timeStyle }}>00:00</span>
      <div
        ref={grid}
        style={{
          display: "grid",
          gridTemplateColumns: agendaColumns(0),
          columnGap: 0,
          rowGap: 2,
          alignItems: "center",
        }}
      >
        {groups.map((group) => (
          <Fragment key={group.day}>
            <div
              style={{
                gridColumn: "1 / -1",
                color: group.day === today ? NOW : tone.title,
                fontFamily: "Roboto, sans-serif",
                fontSize,
                fontWeight: 500,
                padding: "10px 2px 4px",
                borderBottom: `1px solid ${tone.line}`,
              }}
            >
              {weekdayLabel(group.day)}, {formatDay(group.day)} {group.day.slice(0, 4)}
              {group.day === today ? (
                <RitualButton
                  colors={{ text: tone.title, background: tone.field, outline: tone.edge }}
                  fontSize={fontSize}
                  onPress={onRitual}
                />
              ) : null}
            </div>
            {group.rows.map((row) => (
              <AgendaLine
                key={row.key}
                row={row}
                tone={tone}
                fontSize={fontSize}
                timeStyle={timeStyle}
                height={rowHeight}
                onOpen={(node) => {
                  if (row.event) onOpenEvent(row.event, node);
                  else if (row.taskId) onOpenTask(row.taskId, node, row.blockId);
                }}
              />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function AgendaLine({
  row,
  tone,
  fontSize,
  timeStyle,
  height,
  onOpen,
}: {
  row: AgendaRow;
  tone: GridTone;
  fontSize: number;
  timeStyle: ReturnType<typeof clockStyle>;
  height: number;
  onOpen: (node: HTMLElement) => void;
}) {
  const face = eventTone(row.event?.source, tone);
  return (
    <div
      role="button"
      tabIndex={0}
      data-editor-anchor="record"
      data-event-id={row.event?.id}
      data-starts-at={row.event?.starts_at}
      data-task-id={row.taskId ?? undefined}
      data-note-drop={row.event?.id ?? row.taskId ?? undefined}
      data-note-kind={row.event ? "event" : row.taskId ? "task" : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen(event.currentTarget);
      }}
      style={{
        display: "grid",
        gridColumn: "1 / -1",
        gridTemplateColumns: "subgrid",
        alignItems: "center",
        height,
        padding: 0,
        border: "none",
        borderRadius: 0,
        background: row.event ? face.fill : tone.fill,
        color: tone.title,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        textAlign: "left",
        cursor: "pointer",
        minWidth: 0,
      }}
    >
      <span style={{ ...timeStyle, color: row.event ? face.border : tone.border }}>{row.time ?? ""}</span>
      <span />
      <span style={{ ...timeStyle, color: row.event ? face.border : tone.border }}>{row.end ?? ""}</span>
      <span />
      <span style={{ display: "flex", gap: 8, minWidth: 0, alignItems: "flex-start", paddingRight: 3 }}>
        <span aria-hidden style={{ width: 8, height: 8, marginTop: Math.max(0, Math.round((fontSize - 8) / 2)), borderRadius: 4, background: priorityMark[row.priority ?? 3], flex: "none", visibility: row.taskId ? "visible" : "hidden" }} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: "0 1 auto", minWidth: 0, textDecoration: row.done ? "line-through" : undefined }}>{row.title}</span>
        {row.detail ? (
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: tone.meta, fontWeight: 400, flex: "1 1 auto", minWidth: 0 }}>
            {row.detail}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function agendaColumns(clock: number): string {
  const time = clock > 0 ? `${clock}px` : "max-content";
  return `${time} 8px ${time} 4px minmax(0, 1fr)`;
}

function clockStyle(fontSize: number) {
  return {
    boxSizing: "border-box" as const,
    paddingLeft: 3,
    fontFamily: "Roboto, sans-serif",
    fontSize,
    lineHeight: `${fontSize}px`,
    fontWeight: 500 as const,
    fontVariantNumeric: "tabular-nums" as const,
    whiteSpace: "nowrap" as const,
  };
}
