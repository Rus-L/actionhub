import { useLayoutEffect, useRef } from "react";

import { deadlineColor, deadlineHeat } from "../../shared/deadline";
import { dayLabel } from "../work/controls";
import { GRID } from "../calendar/gridFace";
import { LabelChips } from "../work/LabelChips";
import type { LabelTone } from "../work/labelColor";
import { dark, priorityMark, type Palette } from "../../theme/tokens";

export function deadlineWhen(
  iso: string | null | undefined,
  today: string,
  darkTheme: boolean,
  plainColor?: string,
): { text: string; color: string } | null {
  if (!iso) return null;
  const heat = deadlineHeat(iso, today);
  if (!heat) return null;
  return { text: dayLabel(iso), color: plainColor ?? deadlineColor(heat, darkTheme) };
}

export function taskLine(fontSize: number): number {
  return Math.round(fontSize * 1.2);
}

export function TaskFace({
  title,
  priority,
  done,
  deadline,
  today,
  onCalendar,
  notes = [],
  tags = [],
  onRemoveTag,
  colors,
  fontSize,
}: {
  title: string;
  priority: 1 | 2 | 3 | 4 | null;
  done: boolean;
  deadline: string | null;
  today: string;
  onCalendar: boolean;
  notes?: readonly { title: string }[];
  tags?: readonly LabelTone[];
  onRemoveTag?: (label: LabelTone) => void;
  colors: Palette;
  fontSize: number;
}) {
  const line = taskLine(fontSize);
  const when = dayLabel(deadline);
  const heat = !done && deadline ? deadlineHeat(deadline, today) : null;
  const paint = heat ? deadlineColor(heat, colors.background === dark.background) : undefined;
  const green = colors.background === dark.background ? GRID.dark.border : GRID.light.border;
  const caption = Math.max(11, fontSize - 2);
  const root = useRef<HTMLDivElement>(null);
  const gap = useRef<HTMLSpanElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = root.current;
    const spacer = gap.current;
    const mark = icon.current;
    if (!box || !onCalendar || !spacer || !mark) return;
    let framing = false;
    const place = () => {
      if (framing) return;
      framing = true;
      mark.style.position = "absolute";
      spacer.style.height = "0px";
      const iconHeight = fontSize;
      const full = box.getBoundingClientRect().height;
      mark.style.position = "";
      const lift = (height: number) => {
        const next = `${Math.max(0, Math.round(height))}px`;
        if (spacer.style.height !== next) spacer.style.height = next;
      };
      lift(full - iconHeight);
      const grown = box.getBoundingClientRect().height;
      if (grown > full + 0.5) lift(grown - iconHeight);
      framing = false;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, [title, when, fontSize, onCalendar, done, notes.length, tags.length]);
  return (
    <div ref={root} style={{ display: "flow-root" }}>
      <span
        aria-hidden
        style={{
          float: "left",
          width: 8,
          height: 8,
          marginTop: Math.round((line - 8) / 2),
          marginRight: 8,
          borderRadius: 4,
          background: priorityMark[priority ?? 3],
        }}
      />
      {onCalendar ? (
        <>
          <span ref={gap} aria-hidden style={{ float: "right", width: 0 }} />
          <span
            ref={icon}
            className="material-symbols-outlined"
            aria-hidden
            style={{ float: "right", clear: "right", width: fontSize, height: fontSize, marginLeft: 4, fontSize, lineHeight: `${fontSize}px`, color: green }}
          >
            calendar_today
          </span>
        </>
      ) : null}
      <span style={{ lineHeight: `${line}px`, overflowWrap: "anywhere" }}>
        <span style={{ textDecoration: done ? "line-through" : undefined }}>{title}</span>
        <LabelChips labels={tags} fontSize={fontSize} inline onRemove={onRemoveTag} />
      </span>
      {notes.length > 0 ? (
        <div style={{ fontSize: caption, lineHeight: `${caption}px`, color: colors.frame, overflowWrap: "anywhere" }}>
          <span className="material-symbols-outlined" aria-hidden style={{ fontSize: caption, lineHeight: `${caption}px`, verticalAlign: "middle", marginRight: 4 }}>
            sticky_note_2
          </span>
          {notes.map((item) => item.title).join(", ")}
        </div>
      ) : null}
      {when ? (
        <div style={{ fontSize: caption, lineHeight: `${caption}px`, color: paint, overflowWrap: "anywhere" }}>{when}</div>
      ) : null}
    </div>
  );
}
