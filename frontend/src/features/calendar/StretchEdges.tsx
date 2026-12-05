import { useEffect, useRef } from "react";

import { wallClock, zonedStamp } from "../../shared/week";
import { suppressGridClick } from "./drag";
import { pointerMinutes, resizeInstant, showsEndEdge, showsStartEdge } from "./stretch";

export function StretchEdges({
  day,
  timeZone,
  hourHeight,
  startsAt,
  endsAt,
  stroke,
  onPreview,
  onCommit,
}: {
  day: string;
  timeZone: string;
  hourHeight: number;
  startsAt: string;
  endsAt: string;
  stroke: string;
  onPreview: (startsAt: string, endsAt: string) => boolean | void;
  onCommit: (startsAt: string, endsAt: string) => void;
}) {
  const start = wallClock(startsAt, timeZone);
  const end = wallClock(endsAt, timeZone);
  return (
    <>
      {showsStartEdge(day, start) ? (
        <StretchHandle edge="start" day={day} timeZone={timeZone} hourHeight={hourHeight} startsAt={startsAt} endsAt={endsAt} stroke={stroke} onPreview={onPreview} onCommit={onCommit} />
      ) : null}
      {showsEndEdge(day, end) ? (
        <StretchHandle edge="end" day={day} timeZone={timeZone} hourHeight={hourHeight} startsAt={startsAt} endsAt={endsAt} stroke={stroke} onPreview={onPreview} onCommit={onCommit} />
      ) : null}
    </>
  );
}

function StretchHandle({
  edge,
  day,
  timeZone,
  hourHeight,
  startsAt,
  endsAt,
  stroke,
  onPreview,
  onCommit,
}: {
  edge: "start" | "end";
  day: string;
  timeZone: string;
  hourHeight: number;
  startsAt: string;
  endsAt: string;
  stroke: string;
  onPreview: (startsAt: string, endsAt: string) => boolean | void;
  onCommit: (startsAt: string, endsAt: string) => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const live = useRef({ day, timeZone, hourHeight, startsAt, endsAt, onPreview, onCommit });
  live.current = { day, timeZone, hourHeight, startsAt, endsAt, onPreview, onCommit };
  useEffect(() => {
    const handle = node.current;
    if (!handle) return undefined;
    const down = (event: PointerEvent) => {
      event.stopPropagation();
      event.preventDefault();
      const column = handle.closest("[data-drop-day]");
      if (!(column instanceof HTMLElement)) return;
      const props = live.current;
      const origin = { startsAt: props.startsAt, endsAt: props.endsAt };
      let accepted = origin;
      let moved = false;
      const apply = (point: PointerEvent) => {
        const current = live.current;
        const minutes = pointerMinutes(point.clientY - column.getBoundingClientRect().top, current.hourHeight);
        const next = resizeInstant(edge, current.day, minutes, wallClock(origin.startsAt, current.timeZone), wallClock(origin.endsAt, current.timeZone));
        const starts = edge === "start" ? zonedStamp(next.date, next.minutes, current.timeZone) : origin.startsAt;
        const ends = edge === "end" ? zonedStamp(next.date, next.minutes, current.timeZone) : origin.endsAt;
        if (starts === accepted.startsAt && ends === accepted.endsAt) return;
        if (current.onPreview(starts, ends) === false) return;
        accepted = { startsAt: starts, endsAt: ends };
        moved = true;
      };
      const finish = () => {
        handle.removeEventListener("pointermove", apply);
        handle.removeEventListener("pointerup", finish);
        handle.removeEventListener("pointercancel", finish);
        if (!moved) return;
        suppressGridClick();
        live.current.onCommit(accepted.startsAt, accepted.endsAt);
      };
      handle.addEventListener("pointermove", apply);
      handle.addEventListener("pointerup", finish);
      handle.addEventListener("pointercancel", finish);
      handle.setPointerCapture(event.pointerId);
    };
    const stopClick = (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
    };
    handle.addEventListener("pointerdown", down);
    handle.addEventListener("click", stopClick);
    return () => {
      handle.removeEventListener("pointerdown", down);
      handle.removeEventListener("click", stopClick);
    };
  }, [edge]);
  return (
    <div
      ref={node}
      className={`stretch-edge stretch-edge-${edge}`}
      style={{ ["--stretch-stroke" as string]: stroke }}
    />
  );
}
