import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { Palette } from "../../theme/tokens";
import { editorOutline, fitCard, placedAnchor, placeEditor, type EditorPlacement } from "./placeEditor";

const ARROW_DEPTH = 10;

export function EditorFrame({
  anchor,
  colors,
  label,
  onClose,
  onSave,
  layoutKey = "",
  preferredWidth,
  fill,
  compact = false,
  drop = null,
  children,
}: {
  anchor: HTMLElement;
  colors: Palette;
  label: string;
  onClose: () => void;
  onSave: () => void;
  layoutKey?: string;
  preferredWidth?: number;
  fill?: string;
  compact?: boolean;
  drop?: { id: string; kind: "task" | "event" } | null;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const placeRef = useRef<EditorPlacement | null>(null);
  const sized = useRef<{ width: number; height: number } | null>(null);
  const [place, setPlace] = useState<EditorPlacement | null>(null);
  const [boxHeight, setBoxHeight] = useState(0);
  const [held, setHeld] = useState(false);

  const applySize = (width: number, height: number, base?: EditorPlacement) => {
    const node = body.current;
    const current = base ?? placeRef.current;
    if (!node || !current) return;
    const box = placedAnchor(anchor, anchor.getBoundingClientRect());
    if (!box) return;
    const next = fitCard(box, current, width, height, { width: window.innerWidth, height: window.innerHeight });
    sized.current = { width: next.width, height: next.height };
    holdSize(node, next.height);
    setHeld(true);
    placeRef.current = next;
    setBoxHeight(next.height);
    setPlace((existing) => (existing && samePlace(existing, next) ? existing : next));
  };

  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return;
    const measure = () => {
      const box = placedAnchor(anchor, anchor.getBoundingClientRect());
      if (!box) return;
      const held = sized.current;
      const current = placeRef.current;
      if (held && current) {
        const next = fitCard(box, current, held.width, held.height, { width: window.innerWidth, height: window.innerHeight });
        holdSize(node, next.height);
        setHeld(true);
        placeRef.current = next;
        setBoxHeight(next.height);
        setPlace((existing) => (existing && samePlace(existing, next) ? existing : next));
        return;
      }
      const natural = node.scrollHeight;
      if (natural < 8) return;
      const next = placeEditor(box, natural, { width: window.innerWidth, height: window.innerHeight }, preferredWidth);
      const scroll = natural > next.height + 1;
      node.style.height = "";
      setHeld(false);
      node.style.maxHeight = scroll ? `${next.height}px` : "";
      node.style.overflowY = scroll ? "auto" : "visible";
      placeRef.current = next;
      setBoxHeight(node.offsetHeight);
      setPlace((existing) => (existing && samePlace(existing, next) ? existing : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    const watch = (element: Element) => observer.observe(element);
    const scan = () => {
      watch(node);
      node.querySelectorAll("*").forEach(watch);
    };
    scan();
    const mutations = new MutationObserver(() => {
      scan();
      measure();
    });
    mutations.observe(node, { childList: true, subtree: true });
    observer.observe(anchor);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [anchor, layoutKey, preferredWidth]);

  const startResize = (event: ReactPointerEvent<HTMLDivElement>, axis: "x" | "y" | "both") => {
    const node = body.current;
    const current = placeRef.current;
    if (!node || !current) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const originX = event.clientX;
    const originY = event.clientY;
    const originW = current.width;
    const originH = node.offsetHeight;
    const onMove = (move: PointerEvent) => {
      const width = axis === "y" ? originW : originW + move.clientX - originX;
      const height = axis === "x" ? originH : originH + move.clientY - originY;
      applySize(width, height, current);
    };
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
    };
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
  };

  const style = {
    left: place?.left ?? 0,
    top: place?.top ?? 0,
    width: place?.width,
    visibility: place ? "visible" : "hidden",
  } as CSSProperties;
  const shape = place && boxHeight > 0 ? editorShape(place, boxHeight) : null;

  return createPortal(
    <div
      className="editor-pop"
      role="dialog"
      aria-label={label}
      style={style}
      data-note-drop={drop?.id}
      data-note-kind={drop?.kind}
      onKeyDown={(event) => onEditorKey(event, onClose, onSave)}
    >
      {shape ? (
        <svg className="editor-shape" width={shape.width} height={shape.height} viewBox={shape.viewBox} style={{ left: shape.left, top: shape.top }} aria-hidden="true">
          <path d={editorOutline(place!.width, boxHeight, place!.arrowSide, place!.arrow)} fill={fill ?? colors.background} stroke={colors.frame} strokeWidth={1.5} strokeLinejoin="miter" />
        </svg>
      ) : null}
      <div ref={body} className={compact ? "editor-pop-body editor-menu" : held ? "editor-pop-body is-held" : "editor-pop-body"}>{children}</div>
      {place && !compact ? (
        <>
          <div className="editor-resize editor-resize-x" onPointerDown={(event) => startResize(event, "x")} />
          <div className="editor-resize editor-resize-y" onPointerDown={(event) => startResize(event, "y")} />
          <div className="editor-resize editor-resize-xy" onPointerDown={(event) => startResize(event, "both")} />
        </>
      ) : null}
    </div>,
    document.body,
  );
}

function onEditorKey(event: { key: string; shiftKey: boolean; target: EventTarget | null; preventDefault: () => void }, onClose: () => void, onSave: () => void) {
  if (event.key === "Escape") onClose();
  if (event.key !== "Enter" || event.shiftKey) return;
  const target = event.target;
  if (target instanceof HTMLTextAreaElement) return;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
  event.preventDefault();
  onSave();
}

function editorShape(place: EditorPlacement, height: number) {
  const pad = 2;
  const extraX = place.arrowSide === "left" || place.arrowSide === "right" ? ARROW_DEPTH : 0;
  const extraY = place.arrowSide === "top" || place.arrowSide === "bottom" ? ARROW_DEPTH : 0;
  const x = (place.arrowSide === "left" ? -ARROW_DEPTH : 0) - pad;
  const y = (place.arrowSide === "top" ? -ARROW_DEPTH : 0) - pad;
  const width = place.width + extraX + pad * 2;
  const box = height + (place.arrowSide === "bottom" ? ARROW_DEPTH : extraY) + pad * 2;
  return {
    width,
    height: box,
    viewBox: `${x} ${y} ${width} ${box}`,
    left: x,
    top: y,
  };
}

function holdSize(node: HTMLDivElement, height: number) {
  node.style.height = `${height}px`;
  node.style.maxHeight = `${height}px`;
  node.style.overflowY = "auto";
}

function samePlace(left: EditorPlacement, right: EditorPlacement) {
  return left.left === right.left
    && left.top === right.top
    && left.width === right.width
    && left.height === right.height
    && left.arrow === right.arrow
    && left.arrowSide === right.arrowSide;
}
