import { useLayoutEffect, useRef, useState } from "react";

import { weekdayLabel } from "../../shared/week";
import { priorityMark } from "../../theme/tokens";
import { eventTone, type GridTone } from "./gridFace";
import { RitualButton } from "./RitualDay";
import { monthChips, visibleChipCount, type MonthChip } from "./monthChips";

const NOW = "#C62828";
const ON_NOW = "#F4F5F6";

type Status = "todo" | "queued" | "in_progress" | "waiting" | "done" | "archived" | "series";
type Timed = { id: string; title: string; starts_at: string; ends_at: string; source?: string };
type Block = Timed & { task_id: string; status: Status };
type Dated = { id: string; title: string; due_at: string | null; deadline: string | null; status: Status };

export function MonthView({
  days,
  month,
  today,
  events,
  blocks,
  tasks,
  timeZone,
  fontSize,
  tone,
  onOpenDay,
  onOpenChip,
  onRitual,
}: {
  days: string[];
  month: string;
  today: string;
  events: readonly Timed[];
  blocks: readonly Block[];
  tasks: readonly Dated[];
  timeZone: string;
  fontSize: number;
  tone: GridTone;
  onOpenDay: (iso: string) => void;
  onOpenChip: (chip: MonthChip, node: HTMLElement) => void;
  onRitual: () => void;
}) {
  const names = days.slice(0, 7);
  return (
    <div style={{ height: "100%", minHeight: 0, display: "flex", flexDirection: "column", padding: "0 8px 8px", background: tone.field }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
        {names.map((day) => (
          <div key={day} style={{ textAlign: "center", color: tone.title, fontSize, fontFamily: "Roboto, sans-serif", padding: "2px 0" }}>
            {weekdayLabel(day)}
          </div>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gridTemplateRows: "repeat(6, 1fr)", gap: 1, background: tone.line }}>
        {days.map((day) => (
          <MonthDay
            key={day}
            day={day}
            outside={day.slice(0, 7) !== month}
            today={day === today}
            items={monthChips(day, events, blocks, tasks, timeZone)}
            sources={events}
            fontSize={fontSize}
            tone={tone}
            onOpenDay={onOpenDay}
            onOpenChip={onOpenChip}
            onRitual={onRitual}
          />
        ))}
      </div>
    </div>
  );
}

function MonthDay({
  day,
  outside,
  today,
  items,
  sources,
  fontSize,
  tone,
  onOpenDay,
  onOpenChip,
  onRitual,
}: {
  day: string;
  outside: boolean;
  today: boolean;
  items: MonthChip[];
  sources: readonly Timed[];
  fontSize: number;
  tone: GridTone;
  onOpenDay: (iso: string) => void;
  onOpenChip: (chip: MonthChip, node: HTMLElement) => void;
  onRitual: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return undefined;
    const update = () => setHeight(node.clientHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const chip = fontSize + 4;
  const gap = 2;
  const shown = height > 0 ? visibleChipCount(height, chip, gap, chip, items.length) : items.length;
  const hidden = items.length - shown;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={items.length > 0 ? `${day}, ${affairs(items.length)}` : day}
      onClick={() => onOpenDay(day)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpenDay(day);
      }}
      style={{
        minHeight: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 1,
        padding: "2px 2px",
        overflow: "hidden",
        border: "none",
        borderRadius: 0,
        background: tone.field,
        color: tone.title,
        opacity: outside && !today ? 0.4 : 1,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      <div style={{ flex: "none", minHeight: 24, display: "flex", alignItems: "center", flexWrap: "wrap" }}>
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            display: "grid",
            placeItems: "center",
            background: today ? NOW : "transparent",
            color: today ? ON_NOW : tone.title,
            fontSize,
            lineHeight: 1,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span style={{ display: "block", lineHeight: 1, transform: "translateY(1px)" }}>{Number(day.slice(8))}</span>
        </div>
        {today ? (
          <RitualButton
            colors={{ text: tone.title, background: tone.field, outline: tone.edge }}
            fontSize={fontSize}
            onPress={onRitual}
          />
        ) : null}
      </div>
      <div ref={body} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap, overflow: "hidden" }}>
        {items.slice(0, shown).map((item) => {
          const face = eventTone(sources.find((event) => event.id === item.eventId)?.source, tone);
          return (
          <CalendarChip
            key={item.key}
            item={item}
            tone={tone}
            fontSize={fontSize}
            fill={item.eventId ? face.fill : tone.fill}
            mark={item.eventId ? face.border : tone.border}
            onOpen={(node) => onOpenChip(item, node)}
          />
          );
        })}
        {hidden > 0 ? (
          <div style={{ flex: "none", height: chip, lineHeight: `${chip}px`, marginTop: "auto", textAlign: "center", color: tone.meta }}>
            +{hidden}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function CalendarChip({
  item,
  tone,
  fontSize,
  fill,
  mark,
  onOpen,
  gridAnchor = true,
}: {
  item: MonthChip;
  tone: GridTone;
  fontSize: number;
  fill: string;
  mark: string;
  onOpen: (node: HTMLElement) => void;
  gridAnchor?: boolean;
}) {
  const chip = fontSize + 4;
  const timeSize = Math.max(10, fontSize - 2);
  return (
    <div
      role="button"
      tabIndex={0}
      data-editor-anchor="record"
      data-event-id={item.eventId ?? undefined}
      data-starts-at={item.startsAt ?? undefined}
      data-task-id={gridAnchor ? item.taskId ?? undefined : undefined}
      data-note-drop={item.eventId ?? item.taskId ?? undefined}
      data-note-kind={item.eventId ? "event" : item.taskId ? "task" : undefined}
      title={item.time ? `${item.time} ${item.title}` : item.title}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(event.currentTarget);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        onOpen(event.currentTarget);
      }}
      style={{
        flex: "none",
        height: chip,
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "0 3px",
        borderRadius: 0,
        background: fill,
        overflow: "hidden",
        boxSizing: "border-box",
        cursor: "pointer",
      }}
    >
      {item.time ? (
        <span style={{ flex: "none", color: mark, fontSize: timeSize, lineHeight: `${timeSize}px`, fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>
          {item.time}
        </span>
      ) : null}
      {item.priority != null ? (
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: priorityMark[item.priority], flex: "none" }} />
      ) : null}
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: tone.title, fontSize, lineHeight: `${fontSize}px`, textDecoration: item.done ? "line-through" : undefined }}>
        {item.title}
      </span>
    </div>
  );
}

function affairs(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 > 10 && mod100 < 20) return `${count} дел`;
  if (mod10 === 1) return `${count} дело`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} дела`;
  return `${count} дел`;
}
