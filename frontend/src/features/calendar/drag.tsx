import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { blockSnapMinutes } from "../../shared/week";
import type { Palette } from "../../theme/tokens";
import { updateNote } from "../../api/work";
import { notifyWork } from "./refresh";
import { connectNote } from "../work/noteLinks";

export type GridDrop = {
  kind: "task" | "block" | "event" | "occurrence" | "event-occurrence";
  id: string;
  day: string;
  minutes: number;
  original?: string;
};

type GridBinding = {
  hourHeight: number;
  onDrop: (drop: GridDrop) => void;
};

type DragApi = {
  binding: RefObject<GridBinding | null>;
  dragging: RefObject<boolean>;
};

const DragContext = createContext<DragApi | null>(null);

type Ghost = { title: string; block: boolean; fill: string | null; outline: string | null; dashed: boolean };

export function DragBoard({ colors, children }: { colors: Palette; children: ReactNode }) {
  const binding = useRef<GridBinding | null>(null);
  const dragging = useRef(false);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const api = useMemo<DragApi>(() => ({ binding, dragging }), []);
  return (
    <DragContext.Provider value={api}>
      <DndContext
        sensors={sensors}
        onDragStart={(event) => {
          dragging.current = true;
          suppressClicksUntil = Number.POSITIVE_INFINITY;
          rememberPointer(event.activatorEvent);
          watchPointer(true);
          beginSnap(event, colors.outline);
          paintSnap();
          noteDragging = event.active.data.current?.kind === "note";
          if (noteDragging) document.documentElement.style.setProperty("--note-drop", colors.today);
          const title = event.active.data.current?.title;
          setGhost({ title: typeof title === "string" ? title : "", ...blockBox(event) });
        }}
        onDragEnd={(event) => {
          watchPointer(false);
          dragging.current = false;
          suppressClicksUntil = Date.now() + 400;
          setGhost(null);
          if (event.active.data.current?.kind === "note") {
            paintNoteTarget();
            takeNoteTarget();
            const noteId = event.active.data.current.id;
            const place = notePlaceUnder(pointer.x, pointer.y);
            if (typeof noteId === "string" && place?.kind === "parent") {
              const parentId = place.node.dataset.noteParent || null;
              if (parentId !== noteId) {
                void updateNote(noteId, { parent_id: parentId }).then(() => notifyWork()).catch(() => undefined);
              }
            } else if (typeof noteId === "string" && place?.kind === "drop" && place.node.dataset.noteDrop) {
              void connectNote(noteId, place.node.dataset.noteDrop).catch(() => undefined);
            }
            clearSnap();
            return;
          }
          finishDrop(event, binding.current);
          clearSnap();
        }}
        onDragCancel={() => {
          watchPointer(false);
          dragging.current = false;
          suppressClicksUntil = Date.now() + 400;
          clearSnap();
          setGhost(null);
          takeNoteTarget();
        }}
      >
        {children}
        <div ref={(node) => { snapNode = node; }} className="grid-snap" hidden />
        <DragOverlay dropAnimation={null} className="drag-overlay" style={{ pointerEvents: "none" }}>
          {ghost === null ? null : (
            <div
              className="drag-ghost"
              style={{
                color: colors.text,
                background: ghost.fill ?? colors.surface,
                border: `1.5px ${ghost.dashed ? "dashed" : "solid"} ${ghost.outline ?? colors.outline}`,
                pointerEvents: "none",
                boxSizing: "border-box",
                width: ghost.block ? "100%" : undefined,
                height: ghost.block ? "100%" : undefined,
                maxWidth: ghost.block ? "none" : undefined,
                overflow: "hidden",
              }}
            >
              {ghost.title}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </DragContext.Provider>
  );
}

export function useBindGrid(hourHeight: number, onDrop: (drop: GridDrop) => void): void {
  const api = useContext(DragContext);
  const dropRef = useRef(onDrop);
  const heightRef = useRef(hourHeight);
  dropRef.current = onDrop;
  heightRef.current = hourHeight;
  useEffect(() => {
    if (!api) return undefined;
    api.binding.current = {
      get hourHeight() {
        return heightRef.current;
      },
      onDrop: (drop) => dropRef.current(drop),
    };
    bound = api.binding;
    return () => {
      api.binding.current = null;
      if (bound === api.binding) bound = null;
    };
  }, [api]);
}

export function useDragFlag(): RefObject<boolean> {
  const api = useContext(DragContext);
  return api?.dragging ?? fallbackFlag;
}

const fallbackFlag = { current: false };
const pointer = { x: 0, y: 0 };
let suppressClicksUntil = 0;
let bound: RefObject<GridBinding | null> | null = null;
let snapNode: HTMLDivElement | null = null;
let grabOffset = 0;
let dragMinutes = 30;
let gridDrag = false;
let snapLive = false;
let snapBorder = "";

export function gridClickSuppressed(): boolean {
  return Date.now() < suppressClicksUntil;
}

export function suppressGridClick(ms = 400): void {
  suppressClicksUntil = Date.now() + ms;
}

let noteDragging = false;
let noteTarget: HTMLElement | null = null;

function notePlaceUnder(x: number, y: number): { kind: "parent" | "drop"; node: HTMLElement } | null {
  for (const node of document.elementsFromPoint(x, y)) {
    if (!(node instanceof Element) || node.closest(".drag-overlay, .drag-ghost")) continue;
    const parent = node.closest("[data-note-parent]");
    const drop = node.closest("[data-note-drop]");
    if (parent instanceof HTMLElement && drop instanceof HTMLElement) {
      return parent.contains(drop) ? { kind: "drop", node: drop } : { kind: "parent", node: parent };
    }
    if (drop instanceof HTMLElement) return { kind: "drop", node: drop };
    if (parent instanceof HTMLElement) return { kind: "parent", node: parent };
  }
  return null;
}

function noteDropUnder(x: number, y: number): HTMLElement | null {
  for (const node of document.elementsFromPoint(x, y)) {
    if (!(node instanceof Element) || node.closest(".drag-overlay, .drag-ghost")) continue;
    const mark = node.closest("[data-note-drop]");
    if (mark instanceof HTMLElement && mark.dataset.noteDrop) return mark;
  }
  return null;
}

function paintNoteTarget() {
  if (!noteDragging) return;
  const mark = noteDropUnder(pointer.x, pointer.y);
  if (mark === noteTarget) return;
  noteTarget?.classList.remove("is-note-target");
  mark?.classList.add("is-note-target");
  noteTarget = mark;
}

function takeNoteTarget(): HTMLElement | null {
  const target = noteTarget;
  noteTarget?.classList.remove("is-note-target");
  noteTarget = null;
  noteDragging = false;
  document.documentElement.style.removeProperty("--note-drop");
  return target;
}

function trackPointer(event: Event) {
  if (!("clientX" in event) || !("clientY" in event)) return;
  const point = event as Event & { clientX: number; clientY: number };
  if (typeof point.clientX !== "number" || typeof point.clientY !== "number") return;
  pointer.x = point.clientX;
  pointer.y = point.clientY;
  paintNoteTarget();
  paintSnap();
}

function rememberPointer(source: Event | null) {
  if (source) trackPointer(source);
}

function watchPointer(active: boolean) {
  const method = active ? "addEventListener" : "removeEventListener";
  window[method]("pointermove", trackPointer);
  window[method]("pointerup", trackPointer, true);
}

export function useNoteDrag(noteId: string, title: string) {
  return useDraggable({ id: `note:${noteId}`, data: { kind: "note", id: noteId, title } });
}

export function useTaskDrag(taskId: string, title: string, dragId = `task:${taskId}`) {
  return useDraggable({ id: dragId, data: { kind: "task", id: taskId, title } });
}

export function useBlockDrag(blockId: string, title: string, fill: string, outline: string, minutes: number) {
  return useDraggable({ id: `block:${blockId}`, data: { kind: "block", id: blockId, title, fill, outline, minutes } });
}

export function useEventDrag(eventId: string, title: string, fill: string, outline: string, minutes: number, dashed = false) {
  return useDraggable({ id: `event:${eventId}`, data: { kind: "event", id: eventId, title, fill, outline, minutes, dashed } });
}

export function useEventOccurrenceDrag(eventId: string, original: string, title: string, fill: string, outline: string, minutes: number, dashed = false) {
  return useDraggable({
    id: `event-occurrence:${eventId}:${original}`,
    data: { kind: "event-occurrence", id: eventId, original, title, fill, outline, minutes, dashed },
  });
}

export function useOccurrenceDrag(taskId: string, original: string, title: string, fill: string, outline: string, minutes: number) {
  return useDraggable({
    id: `occurrence:${taskId}:${original}`,
    data: { kind: "occurrence", id: taskId, original, title, fill, outline, minutes },
  });
}

export function DropColumn({
  day,
  style,
  children,
}: {
  day: string;
  style: CSSProperties;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: `day:${day}`, data: { day } });
  return (
    <div ref={setNodeRef} data-drop-day={day} style={style}>
      {children}
    </div>
  );
}

function blockBox(event: DragStartEvent): { block: boolean; fill: string | null; outline: string | null; dashed: boolean } {
  const data = event.active.data.current;
  const kind = data?.kind;
  return {
    block: kind === "block" || kind === "event" || kind === "occurrence" || kind === "event-occurrence",
    fill: typeof data?.fill === "string" ? data.fill : null,
    outline: typeof data?.outline === "string" ? data.outline : null,
    dashed: data?.dashed === true,
  };
}

function finishDrop(event: DragEndEvent, binding: GridBinding | null): void {
  if (!binding) return;
  const data = event.active.data.current;
  const kind = data?.kind;
  const allowed = kind === "task" || kind === "block" || kind === "event" || kind === "occurrence" || kind === "event-occurrence";
  if (!data || !allowed || typeof data.id !== "string") return;
  if ((kind === "occurrence" || kind === "event-occurrence") && typeof data.original !== "string") return;
  const column = columnUnder(pointer.x, pointer.y);
  const day = column?.dataset.dropDay;
  if (!column || !day) return;
  binding.onDrop({
    kind: data.kind,
    id: data.id,
    day,
    minutes: blockSnapMinutes(pointer.y, gridDrag ? grabOffset : 0, column.getBoundingClientRect().top, binding.hourHeight),
    original: typeof data.original === "string" ? data.original : undefined,
  });
}

function columnUnder(x: number, y: number): HTMLElement | null {
  for (const node of document.elementsFromPoint(x, y)) {
    if (!(node instanceof Element) || node.closest(".drag-ghost, .drag-overlay, .grid-snap")) continue;
    const column = node.closest("[data-drop-day]");
    if (column instanceof HTMLElement) return column;
  }
  return null;
}

function beginSnap(event: DragStartEvent, fallback: string) {
  const data = event.active.data.current;
  const kind = data?.kind;
  gridDrag = kind === "block" || kind === "event" || kind === "occurrence" || kind === "event-occurrence";
  snapLive = gridDrag || kind === "task";
  if (!snapLive) {
    if (snapNode) snapNode.hidden = true;
    return;
  }
  const initial = event.active.rect.current.initial;
  const down = event.activatorEvent && "clientY" in event.activatorEvent ? Number(event.activatorEvent.clientY) : pointer.y;
  grabOffset = gridDrag && initial && Number.isFinite(down) ? down - initial.top : 0;
  const minutes = data?.minutes;
  dragMinutes = typeof minutes === "number" && minutes > 0 ? minutes : 30;
  snapBorder = typeof data?.outline === "string" ? data.outline : fallback;
}

function clearSnap() {
  gridDrag = false;
  snapLive = false;
  grabOffset = 0;
  if (snapNode) snapNode.hidden = true;
}

function paintSnap() {
  const node = snapNode;
  const binding = bound?.current;
  if (!node || !binding || !snapLive) {
    if (node) node.hidden = true;
    return;
  }
  const column = columnUnder(pointer.x, pointer.y);
  const day = column?.dataset.dropDay;
  if (!column || !day) {
    node.hidden = true;
    return;
  }
  const rect = column.getBoundingClientRect();
  const minutes = blockSnapMinutes(pointer.y, gridDrag ? grabOffset : 0, rect.top, binding.hourHeight);
  const top = rect.top + (minutes / 60) * binding.hourHeight;
  const height = Math.min((dragMinutes / 60) * binding.hourHeight, Math.max(rect.bottom - top, 0));
  if (height <= 0) {
    node.hidden = true;
    return;
  }
  node.hidden = false;
  node.style.left = `${rect.left + 2}px`;
  node.style.top = `${top}px`;
  node.style.width = `${Math.max(rect.width - 4, 0)}px`;
  node.style.height = `${height}px`;
  node.style.borderColor = snapBorder;
}
