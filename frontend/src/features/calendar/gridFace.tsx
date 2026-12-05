import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { openLink } from "../../shared/links";
import type { MeetingLink } from "../../shared/meetings";
import { ServiceMark } from "../../shared/serviceMark";
import { wallClock } from "../../shared/week";
import { clockLabel } from "./eventTime";
import { blockLengthSize, minuteLabel, showsBlockLength } from "./minuteLabel";
import { LabelChips } from "../work/LabelChips";
import type { LabelTone } from "../work/labelColor";

export const GRID = {
  light: {
    field: "#FAF9F7",
    off: "#F0EEEA",
    edge: "#D2D2CF",
    line: "#E6E6E4",
    fill: "#F7FCF4",
    border: "#4E8A3C",
    title: "#242334",
    meta: "#7A7C82",
    whisper: "#B7B8B4",
    check: "#4E8A3C",
    tick: "#242334",
  },
  dark: {
    field: "#232222",
    off: "#1C1B1B",
    edge: "#4E4E4C",
    line: "#343333",
    fill: "#292E26",
    border: "#9ACF7C",
    title: "#EBEBEB",
    meta: "#A7AAA6",
    whisper: "#5C5F5C",
    check: "#A1D780",
    tick: "#232222",
  },
} as const;

export type GridTone = (typeof GRID)[keyof typeof GRID];

const EXCHANGE_BORDER = "#6B5B95";

export function eventOpen(response: string | null | undefined): boolean {
  return response === "none" || response === "tentative";
}

export function eventTone(source: string | null | undefined, tone: GridTone): GridTone {
  if (source !== "exchange") return tone;
  const dark = tone.field === GRID.dark.field;
  return {
    ...tone,
    fill: dark ? "#322E3D" : "#EBE7F2",
    border: EXCHANGE_BORDER,
  } as unknown as GridTone;
}

export const GRID_RADIUS = 4;

export function ContinueMark({ tone }: { tone: GridTone }) {
  return (
    <svg
      aria-hidden
      width={18}
      height={16}
      viewBox="0 0 18 16"
      style={{ position: "absolute", left: "50%", bottom: -16, transform: "translateX(-50%)", pointerEvents: "none", display: "block", overflow: "visible" }}
    >
      <path d="M4.5 0 H13.5 V6.5 H16.5 L9 15 L1.5 6.5 H4.5 Z" fill={tone.fill} />
      <path d="M4.5 1 V6.5 H1.5 L9 15 L16.5 6.5 H13.5 V1" fill="none" stroke={tone.border} strokeWidth={1} strokeLinecap="butt" strokeLinejoin="miter" />
    </svg>
  );
}

export function eventFace(startsAt: string, timeZone: string): string {
  return clockLabel(wallClock(startsAt, timeZone).minutes);
}

export function EventGridBody({
  title,
  detail,
  start,
  tone,
  fontSize,
  check,
  mark,
  marks,
  lead,
  titleColor,
  struck,
  minutes,
  blockHeight,
  when,
  noted = false,
  notes = [],
  onOpenNote,
  labels = [],
  onRemoveLabel,
}: {
  title: string;
  detail?: string | null;
  start: string;
  tone: GridTone;
  fontSize: number;
  check?: ReactNode;
  mark?: string;
  marks?: MeetingLink[];
  lead?: ReactNode;
  titleColor?: string;
  struck?: boolean;
  minutes?: number | null;
  blockHeight?: number | null;
  when?: { text: string; color: string } | null;
  noted?: boolean;
  notes?: readonly { id: string; title: string }[];
  onOpenNote?: (id: string, title: string) => void;
  labels?: readonly LabelTone[];
  onRemoveLabel?: (label: LabelTone) => void;
}) {
  const note = (detail ?? "").trim();
  const timeSize = Math.max(10, fontSize - 2);
  const lengthSize = blockLengthSize(fontSize);
  const length =
    minutes != null && blockHeight != null && showsBlockLength(blockHeight, fontSize)
      ? minuteLabel(minutes)
      : "";
  const linked = noted || notes.length > 0;
  const corner = linked || (marks != null && marks.length > 0);
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "stretch", alignSelf: "stretch", width: "100%", height: "100%", minWidth: 0, padding: "2px 3px 0", boxSizing: "border-box", gap: 3 }}>
      {check ? <div style={{ flex: "none", lineHeight: 0 }}>{check}</div> : null}
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden" }}>
          <span
            style={{
              float: "right",
              marginLeft: 4,
              color: tone.border,
              fontSize: timeSize,
              lineHeight: `${timeSize}px`,
              fontWeight: 500,
              fontFamily: "Roboto, sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {start}
          </span>
          {when ? (
            <span
              style={{
                float: "right",
                marginLeft: 4,
                color: when.color,
                fontSize: timeSize,
                lineHeight: `${timeSize}px`,
                fontWeight: 500,
                fontFamily: "Roboto, sans-serif",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {when.text}
            </span>
          ) : null}
          {mark ? (
            <span
              aria-hidden
              style={{
                float: "left",
                width: 8,
                height: 8,
                marginRight: 4,
                borderRadius: 4,
                background: mark,
              }}
            />
          ) : null}
          {length ? (
            <span aria-hidden style={{ float: "left", width: 0, height: `calc(100% - ${lengthSize}px)` }} />
          ) : null}
          {corner ? <span aria-hidden style={{ float: "right", width: 0, height: "calc(100% - 18px)" }} /> : null}
          {corner ? (
            <div className="grid-marks" style={{ color: tone.border }}>
              {linked ? (
                notes.length > 0 && onOpenNote ? (
                  <NoteMark notes={notes} tone={tone} onOpen={onOpenNote} />
                ) : (
                  <span className="material-symbols-outlined grid-mark" aria-hidden style={{ fontSize: 16, lineHeight: "16px", color: tone.border }}>sticky_note_2</span>
                )
              ) : null}
              {marks?.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  className="grid-mark"
                  aria-label={item.kind === "zoom" ? "Zoom" : "Salutejazz"}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    openLink(item.url);
                  }}
                >
                  <ServiceMark kind={item.kind} />
                </button>
              ))}
            </div>
          ) : null}
          {length ? (
            <span
              style={{
                float: "left",
                clear: "left",
                marginRight: 4,
                color: tone.border,
                fontSize: lengthSize,
                lineHeight: `${lengthSize}px`,
                fontWeight: 400,
                fontFamily: "Roboto, sans-serif",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {length}
            </span>
          ) : null}
          <div
            style={{
              color: titleColor ?? tone.title,
              fontSize,
              lineHeight: `${fontSize}px`,
              fontWeight: 400,
              fontFamily: "Roboto, sans-serif",
              overflowWrap: "anywhere",
            }}
          >
            {lead ? (
              <span aria-hidden="true" style={{ color: tone.title, marginRight: 2 }}>
                {lead}
              </span>
            ) : null}
            <span style={{ textDecoration: struck ? "line-through" : undefined }}>{title}</span>
            <LabelChips labels={labels} fontSize={fontSize} inline onRemove={onRemoveLabel} />
          </div>
          {note ? (
            <div
              style={{
                marginTop: 2,
                color: tone.meta,
                fontSize,
                lineHeight: `${fontSize}px`,
                fontWeight: 400,
                fontFamily: "Roboto, sans-serif",
                overflowWrap: "anywhere",
                whiteSpace: "pre-wrap",
              }}
            >
              {note}
        </div>
      ) : null}
      </div>
    </div>
  );
}

function NoteMark({
  notes,
  tone,
  onOpen,
}: {
  notes: readonly { id: string; title: string }[];
  tone: GridTone;
  onOpen: (id: string, title: string) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!place) return undefined;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (button.current?.contains(target) || menu.current?.contains(target)) return;
      setPlace(null);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [place]);
  const label = notes.length === 1 ? notes[0]?.title || "Заметка" : "Заметки";
  return (
    <>
      <button
        ref={button}
        type="button"
        className="grid-mark"
        aria-label={label}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          const only = notes.length === 1 ? notes[0] : null;
          if (only) {
            onOpen(only.id, only.title);
            return;
          }
          if (place) {
            setPlace(null);
            return;
          }
          const box = event.currentTarget.getBoundingClientRect();
          setPlace({ top: box.bottom + 4, left: Math.max(8, Math.min(box.left, window.innerWidth - 228)) });
        }}
      >
        <span className="material-symbols-outlined" aria-hidden style={{ fontSize: 16, lineHeight: "16px", color: tone.border }}>sticky_note_2</span>
      </button>
      {place ? createPortal(
        <div
          ref={menu}
          className="note-mark-menu"
          style={{
            position: "fixed",
            top: place.top,
            left: place.left,
            zIndex: 40,
            width: 220,
            maxHeight: 240,
            overflow: "auto",
            padding: 4,
            boxSizing: "border-box",
            background: tone.field,
            color: tone.title,
            border: `1px solid ${tone.edge}`,
            borderRadius: 8,
            fontFamily: "Roboto, sans-serif",
            fontSize: 13,
            lineHeight: "18px",
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {notes.map((item) => (
            <button
              key={item.id}
              type="button"
              style={{
                display: "block",
                width: "100%",
                margin: 0,
                padding: "6px 8px",
                border: 0,
                borderRadius: 4,
                background: "transparent",
                color: "inherit",
                font: "inherit",
                textAlign: "left",
                cursor: "pointer",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              onClick={(event) => {
                event.stopPropagation();
                setPlace(null);
                onOpen(item.id, item.title);
              }}
            >
              {item.title.trim() || "Заметка"}
            </button>
          ))}
        </div>,
        document.body,
      ) : null}
    </>
  );
}

