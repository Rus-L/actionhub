import { createElement, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent as ReactClipboardEvent, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { breakLine, checkOf, lineBody, mergeForward, normalizeChecks, removeMarkOrMerge, replaceLineText, toggleCheck } from "../../shared/checks";
import {
  lineCoverage,
  orderedPoints,
  replaceSelection,
  rowIndexAt,
  samePoint,
  selectionText,
  stepHorizontal,
  type TextPoint,
} from "../../shared/checkSelection";
import { descriptionLinks } from "../../shared/links";
import type { Palette } from "../../theme/tokens";
import { placeStepMenu } from "../calendar/placeStepMenu";

export function FieldRow({
  icon,
  color,
  top = false,
  grow = false,
  children,
}: {
  icon: string | ReactNode | null;
  color: string;
  top?: boolean;
  grow?: boolean;
  children: ReactNode;
}) {
  const mark =
    icon == null
      ? createElement("span", { className: "field-row-icon", "aria-hidden": true })
      : typeof icon === "string"
        ? createElement("span", { className: "material-symbols-outlined field-row-icon", "aria-hidden": true }, icon)
        : createElement("span", { className: "field-row-icon", "aria-hidden": true, style: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "auto", height: 32, lineHeight: 0 } }, icon);
  const row = ["field-row", top ? "is-top" : "", grow ? "field-row-grow" : ""].filter(Boolean).join(" ");
  return (
    <div className={row} style={{ color }}>
      {mark}
      <div className="field-row-main">{children}</div>
    </div>
  );
}

export function fieldStyle(colors: Palette, fontSize: number): CSSProperties {
  return {
    boxSizing: "border-box",
    display: "block",
    width: "100%",
    height: fontSize + 26,
    padding: "0 8px",
    lineHeight: "normal",
    fontSize,
    fontFamily: "Roboto, sans-serif",
    color: colors.text,
    backgroundColor: "transparent",
    border: "none",
    outline: "none",
    borderRadius: 8,
    margin: 0,
  };
}

function labelPad(label: string, fontSize: number) {
  return Math.ceil(label.length * fontSize * 0.62) + 16;
}

function useLabel(value: string, initiallyFocused = false) {
  const [focused, setFocused] = useState(initiallyFocused);
  return {
    visible: value.length === 0 && !focused,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
}

function FieldShell({
  label,
  style,
  area,
  visible,
  frame,
  children,
}: {
  label: string;
  style: CSSProperties;
  area?: boolean;
  visible: boolean;
  frame?: CSSProperties;
  children: ReactNode;
}) {
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const shell = {
    "--field-h": typeof style.height === "number" ? `${style.height}px` : "40px",
    "--field-hint": typeof style.color === "string" ? style.color : "currentColor",
    "--field-label-size": `${Math.max(12, fontSize - 1)}px`,
    ...frame,
  } as CSSProperties;
  return (
    <div className={area ? "field-shell is-area" : "field-shell"} style={shell}>
      {visible ? <span className="field-shell-label">{label}</span> : null}
      {children}
    </div>
  );
}

function inset(style: CSSProperties, label: string, visible: boolean): CSSProperties {
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  return { ...style, margin: 0, paddingLeft: visible ? labelPad(label, fontSize) : 8 };
}

export function TitleField({
  label,
  value,
  onChange,
  selectAll,
  style,
  hug = false,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  selectAll: boolean;
  style: CSSProperties;
  hug?: boolean;
  readOnly?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  const labelState = useLabel(value, true);
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const [hugWidth, setHugWidth] = useState(0);
  useLayoutEffect(() => {
    if (!hug || !mirror.current) return;
    const text = mirror.current.offsetWidth;
    const left = labelState.visible ? labelPad(label, fontSize) : 8;
    setHugWidth(Math.ceil(text + left + 10));
  }, [hug, value, fontSize, label, labelState.visible]);
  useEffect(() => {
    if (readOnly) return;
    const node = field.current;
    if (!node) return;
    let keep = true;
    const select = () => {
      if (!keep || !node.isConnected) return;
      node.focus();
      if (selectAll) node.setSelectionRange(0, node.value.length);
    };
    select();
    const frame = requestAnimationFrame(select);
    const soon = window.setTimeout(select, 60);
    const timer = window.setTimeout(() => {
      select();
      keep = false;
    }, 120);
    const stop = () => {
      keep = false;
    };
    node.addEventListener("keydown", stop);
    node.addEventListener("pointerdown", stop);
    node.addEventListener("blur", stop);
    return () => {
      keep = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(soon);
      window.clearTimeout(timer);
      node.removeEventListener("keydown", stop);
      node.removeEventListener("pointerdown", stop);
      node.removeEventListener("blur", stop);
    };
  }, [readOnly, selectAll]);
  const frame = hug && hugWidth > 0 ? { width: hugWidth, maxWidth: "100%", flexGrow: 0, flexShrink: 0, flexBasis: "auto" } : undefined;
  return (
    <FieldShell label={label} style={style} frame={frame} visible={labelState.visible}>
      {hug ? (
        <span
          ref={mirror}
          aria-hidden
          style={{ position: "absolute", visibility: "hidden", whiteSpace: "pre", fontFamily: "Roboto, sans-serif", fontSize, fontWeight: style.fontWeight }}
        >
          {value || " "}
        </span>
      ) : null}
      {createElement("input", {
        ref: field,
        className: "ah-select",
        "aria-label": label,
        value,
        readOnly,
        onFocus: labelState.onFocus,
        onBlur: labelState.onBlur,
        onChange: (event: { target: { value: string } }) => onChange(event.target.value),
        style: { ...inset(style, label, labelState.visible), width: "100%", paddingRight: hug ? 8 : 28 },
      })}
    </FieldShell>
  );
}

export function TextField({
  label,
  value,
  onChange,
  style,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: CSSProperties;
}) {
  const labelState = useLabel(value);
  return (
    <FieldShell label={label} style={style} visible={labelState.visible}>
      {createElement("input", {
        className: "ah-select",
        "aria-label": label,
        value,
        onFocus: labelState.onFocus,
        onBlur: labelState.onBlur,
        onChange: (event: { target: { value: string } }) => onChange(event.target.value),
        style: inset(style, label, labelState.visible),
      })}
    </FieldShell>
  );
}

export function NativeSelect({
  label,
  value,
  onChange,
  style,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: CSSProperties;
  options: { value: string; label: string }[];
}) {
  const labelState = useLabel(value);
  return (
    <FieldShell label={label} style={style} visible={labelState.visible}>
      {createElement(
        "select",
        {
          className: "ah-select",
          "aria-label": label,
          value,
          onFocus: labelState.onFocus,
          onBlur: labelState.onBlur,
          onChange: (event: { target: { value: string } }) => onChange(event.target.value),
          style: inset(style, label, labelState.visible),
        },
        options.map((option) => createElement("option", { key: option.value || "empty", value: option.value }, option.label)),
      )}
    </FieldShell>
  );
}

export function ChoiceField({
  label,
  value,
  onChange,
  style,
  colors,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: CSSProperties;
  colors: Palette;
  options: { value: string; label: string }[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const aligned = useRef(false);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);
  const text = value ? (options.find((option) => option.value === value)?.label ?? "") : "";
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;

  useEffect(() => {
    if (!open || !root.current) return;
    const place = (event?: Event) => {
      const target = event?.target;
      if (
        target instanceof Node &&
        menu.current &&
        (target === menu.current || menu.current.contains(target))
      ) {
        return;
      }
      const rect = root.current?.getBoundingClientRect();
      if (!rect) return;
      setBox(
        placeStepMenu({
          fieldTop: rect.top,
          fieldBottom: rect.bottom,
          fieldLeft: rect.left,
          menuWidth: 180,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }),
      );
    };
    place();
    const close = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (root.current?.contains(target) || menu.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("mousedown", close, true);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("mousedown", close, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      aligned.current = false;
      return;
    }
    if (aligned.current) return;
    const host = menu.current;
    const selected = host?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!host || !selected) return;
    host.scrollTop = Math.max(0, selected.offsetTop - host.clientHeight / 2);
    aligned.current = true;
  }, [open, box]);

  return (
    <div
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <FieldShell label={label} style={style} visible={text.length === 0}>
        <button
          type="button"
          className="ah-select choice-field"
          aria-label={label}
          aria-expanded={open}
          aria-haspopup="listbox"
          style={{ ...inset(style, label, text.length === 0), textAlign: "left", cursor: "pointer" }}
          onClick={() => setOpen((current) => !current)}
        >
          {text}
        </button>
      </FieldShell>
      {open && box
        ? createPortal(
            <div
              ref={menu}
              className="choice-menu"
              role="listbox"
              aria-label={label}
              onWheel={(event) => event.stopPropagation()}
              style={{
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                maxHeight: box.maxHeight,
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
                fontSize,
              }}
            >
              {options.map((option) => (
                <button
                  key={option.value || "empty"}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className="choice-option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <span>{option.label}</span>
                  <span className="material-symbols-outlined choice-check" aria-hidden="true">
                    {option.value === value ? "check" : ""}
                  </span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function NativeDate({
  label,
  value,
  onChange,
  style,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: CSSProperties;
}) {
  const labelState = useLabel(value);
  return (
    <FieldShell label={label} style={style} visible={labelState.visible}>
      {createElement("input", {
        className: value ? "ah-select" : "ah-select ah-date-empty",
        type: "date",
        "aria-label": label,
        value,
        onFocus: labelState.onFocus,
        onBlur: labelState.onBlur,
        onChange: (event: { target: { value: string } }) => onChange(event.target.value),
        style: { ...inset(style, label, labelState.visible), color: value ? style.color : "transparent" },
      })}
    </FieldShell>
  );
}

const AREA_PAD = 6;

export function areaLine(fontSize: number) {
  return Math.round(fontSize * 1.4);
}

export function areaBox(fontSize: number, rows: number) {
  return AREA_PAD * 2 + rows * areaLine(fontSize);
}

export function fittedArea(content: number, min: number, max: number) {
  const height = Math.min(max, Math.max(min, content));
  return { height, scroll: content > max };
}

function PlainArea({
  label,
  value,
  onChange,
  style,
  rows,
  maxRows,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: CSSProperties;
  rows: number;
  maxRows: number;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const min = areaBox(fontSize, rows);
  const max = areaBox(fontSize, maxRows);
  const line = areaLine(fontSize);
  const labelState = useLabel(value);
  const [box, setBox] = useState({ height: min, scroll: false });

  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    let width = -1;
    const fit = () => {
      const nextWidth = node.clientWidth;
      node.style.height = "auto";
      const next = fittedArea(node.scrollHeight, min, max);
      node.style.height = `${next.height}px`;
      node.style.overflowY = next.scroll ? "auto" : "hidden";
      width = nextWidth;
      setBox((current) => (current.height === next.height && current.scroll === next.scroll ? current : next));
    };
    fit();
    const observer = new ResizeObserver(() => {
      if (node.clientWidth !== width) fit();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [value, min, max]);

  const painted = inset({ ...style, height: box.height }, label, labelState.visible);
  delete painted.padding;
  const parts = descriptionLinks(value);
  const showLinks = !editing && parts.some((part) => part.kind === "link");
  const textStyle = {
    ...painted,
    height: box.height,
    paddingTop: AREA_PAD,
    paddingRight: 4,
    paddingBottom: AREA_PAD,
    lineHeight: `${line}px`,
    overflowY: box.scroll ? "auto" : "hidden",
  } as CSSProperties;
  const mirrorStyle = { ...textStyle };
  delete mirrorStyle.height;
  return (
    <FieldShell label={label} style={{ ...style, height: box.height }} area visible={labelState.visible}>
      {createElement("textarea", {
        ref: field,
        className: "ah-select ah-area",
        "aria-label": label,
        value,
        onFocus: () => {
          labelState.onFocus();
          setEditing(true);
        },
        onBlur: () => {
          labelState.onBlur();
          setEditing(false);
        },
        onScroll: () => {
          const node = field.current;
          const mirror = view.current;
          if (node && mirror && mirror.scrollTop !== node.scrollTop) mirror.scrollTop = node.scrollTop;
        },
        onChange: (event: { target: { value: string } }) => onChange(event.target.value),
        style: {
          ...textStyle,
          resize: "none",
          color: showLinks ? "transparent" : textStyle.color,
          caretColor: showLinks ? "transparent" : undefined,
        },
      })}
      {showLinks
        ? createElement(
            "div",
            {
              ref: view,
              className: "ah-area-links",
              style: mirrorStyle,
              onScroll: () => {
                const node = field.current;
                const mirror = view.current;
                if (node && mirror && node.scrollTop !== mirror.scrollTop) node.scrollTop = mirror.scrollTop;
              },
              onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => {
                if ((event.target as HTMLElement).closest("a")) return;
                const offset = pointOffset(event.currentTarget, event.clientX, event.clientY);
                event.preventDefault();
                const node = field.current;
                node?.focus();
                const place = offset < 0 ? value.length : Math.min(offset, value.length);
                node?.setSelectionRange(place, place);
              },
            },
            parts.map((part, index) =>
              part.kind === "link"
                ? createElement(
                    "a",
                    {
                      key: index,
                      href: part.url,
                      target: "_blank",
                      rel: "noopener noreferrer",
                      onPointerDown: (event: ReactPointerEvent<HTMLAnchorElement>) => {
                        event.preventDefault();
                        event.stopPropagation();
                      },
                      onPointerUp: (event: ReactPointerEvent<HTMLAnchorElement>) => {
                        event.preventDefault();
                        event.stopPropagation();
                        window.open(part.url, "_blank", "noopener,noreferrer");
                      },
                    },
                    part.text,
                  )
                : createElement("span", { key: index }, part.text),
            ),
          )
        : null}
    </FieldShell>
  );
}

type AreaProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: CSSProperties;
  rows: number;
  maxRows: number;
  checks?: boolean;
  paper?: string;
  fill?: boolean;
  taskMarks?: { start: number; end: number; taskId: string; blockId: string; done?: boolean }[];
  onOpenTask?: (taskId: string, anchor: HTMLElement) => void;
  onMakeTask?: (line: number) => void;
  onCaret?: (caret: { line: number; caret: number; top: number; left: number } | null) => void;
};

export function NativeArea({ checks = false, paper, fill = false, taskMarks, onOpenTask, onMakeTask, onCaret, ...props }: AreaProps) {
  if (checks) return <CheckEditor {...props} paper={paper} fill={fill} taskMarks={taskMarks} onOpenTask={onOpenTask} onMakeTask={onMakeTask} onCaret={onCaret} />;
  return <PlainArea {...props} />;
}

function pointOffset(root: HTMLElement, x: number, y: number): number {
  const positioned = document.caretPositionFromPoint?.(x, y);
  if (positioned && root.contains(positioned.offsetNode)) {
    return textOffset(root, positioned.offsetNode, positioned.offset);
  }
  const range = document.caretRangeFromPoint?.(x, y);
  if (range && root.contains(range.startContainer)) {
    return textOffset(root, range.startContainer, range.startOffset);
  }
  return -1;
}

function textOffset(root: HTMLElement, node: Node, offset: number): number {
  if (node.nodeType !== Node.TEXT_NODE) return -1;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current = walk.nextNode();
  while (current) {
    if (current === node) return total + offset;
    total += current.textContent?.length ?? 0;
    current = walk.nextNode();
  }
  return -1;
}

function caretPoints(node: HTMLTextAreaElement): { x: number; y: number }[] {
  const mirror = document.createElement("div");
  const style = getComputedStyle(node);
  mirror.style.position = "fixed";
  mirror.style.left = "-9999px";
  mirror.style.top = "0";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "anywhere";
  mirror.style.width = `${node.clientWidth}px`;
  mirror.style.font = style.font;
  mirror.style.lineHeight = style.lineHeight;
  mirror.style.letterSpacing = style.letterSpacing;
  mirror.style.padding = "0";
  mirror.style.border = "0";
  const text = node.value;
  for (let index = 0; index < text.length; index += 1) {
    const mark = document.createElement("span");
    mark.textContent = text[index] ?? "";
    mirror.append(mark);
  }
  const end = document.createElement("span");
  end.textContent = "\u200b";
  mirror.append(end);
  document.body.append(mirror);
  const points = [...mirror.children].map((child) => {
    const mark = child as HTMLElement;
    return { x: mark.offsetLeft, y: mark.offsetTop };
  });
  mirror.remove();
  return points;
}

function nearestOffset(points: { x: number; y: number }[], x: number, y: number, lineHeight: number): number {
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  points.forEach((point, index) => {
    if (Math.abs(point.y - y) > lineHeight / 2) return;
    const dist = Math.abs(point.x - x);
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  });
  return best;
}

function caretInField(node: HTMLTextAreaElement, clientX: number, clientY: number, lineHeight: number): number {
  const rect = node.getBoundingClientRect();
  const points = caretPoints(node);
  if (points.length <= 1) return 0;
  const y = clientY - rect.top;
  let rowY = points[0]?.y ?? 0;
  let best = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const dist = Math.abs(point.y - y);
    if (dist < best) {
      best = dist;
      rowY = point.y;
    }
  }
  return nearestOffset(points, clientX - rect.left, rowY, lineHeight);
}

function pointInLines(
  root: HTMLElement,
  fields: Array<HTMLTextAreaElement | null>,
  clientX: number,
  clientY: number,
  lineHeight: number,
): TextPoint | null {
  const rows = [...root.querySelectorAll<HTMLElement>(".ah-check-row")];
  if (rows.length === 0) return null;
  const index = rowIndexAt(
    rows.map((row) => {
      const rect = row.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }),
    clientY,
  );
  const node = fields[index];
  if (!node) return { line: index, caret: 0 };
  const rect = node.getBoundingClientRect();
  if (clientX < rect.left || clientY < rect.top) return { line: index, caret: 0 };
  if (clientY > rect.bottom || clientX > rect.right) return { line: index, caret: node.value.length };
  return { line: index, caret: caretInField(node, clientX, clientY, lineHeight) };
}

function stepVertical(
  fields: Array<HTMLTextAreaElement | null>,
  lines: string[],
  point: TextPoint,
  direction: -1 | 1,
  lineHeight: number,
): TextPoint {
  const node = fields[point.line];
  const body = lineBody(lines[point.line] ?? "");
  const nextLine = point.line + direction;
  if (!node) {
    if (nextLine < 0 || nextLine >= lines.length) return point;
    const length = lineBody(lines[nextLine] ?? "").length;
    return { line: nextLine, caret: direction < 0 ? length : Math.min(point.caret, length) };
  }
  const points = caretPoints(node);
  const here = points[Math.max(0, Math.min(point.caret, points.length - 1))] ?? { x: 0, y: 0 };
  const endY = points[points.length - 1]?.y ?? 0;
  const first = here.y <= lineHeight / 2;
  const last = here.y >= endY - lineHeight / 2;
  if (direction < 0 && !first) return { line: point.line, caret: nearestOffset(points, here.x, here.y - lineHeight, lineHeight) };
  if (direction > 0 && !last) return { line: point.line, caret: nearestOffset(points, here.x, here.y + lineHeight, lineHeight) };
  if (nextLine < 0) return { line: point.line, caret: 0 };
  if (nextLine >= lines.length) return { line: point.line, caret: body.length };
  const target = fields[nextLine];
  if (!target) {
    const length = lineBody(lines[nextLine] ?? "").length;
    return { line: nextLine, caret: direction < 0 ? length : Math.min(point.caret, length) };
  }
  const targetPoints = caretPoints(target);
  const edgeY = direction < 0 ? (targetPoints[targetPoints.length - 1]?.y ?? 0) : 0;
  return { line: nextLine, caret: nearestOffset(targetPoints, here.x, edgeY, lineHeight) };
}

function CheckEditor({
  label,
  value,
  onChange,
  style,
  rows,
  maxRows,
  paper = "transparent",
  fill = false,
  taskMarks = [],
  onOpenTask,
  onMakeTask,
  onCaret,
}: AreaProps) {
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const line = areaLine(fontSize);
  const min = areaBox(fontSize, rows);
  const max = areaBox(fontSize, maxRows);
  const labelState = useLabel(value);
  const [hot, setHot] = useState<number | null>(null);
  const [allSelected, setAllSelected] = useState(false);
  const [span, setSpan] = useState<{ anchor: TextPoint; focus: TextPoint } | null>(null);
  const [box, setBox] = useState({ height: min, scroll: false });
  const editor = useRef<HTMLDivElement>(null);
  const fields = useRef<Array<HTMLTextAreaElement | null>>([]);
  const place = useRef<{ line: number; caret: number } | null>(null);
  const spanRef = useRef(span);
  const drag = useRef<{ anchor: TextPoint } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const pendingRange = useRef<{ line: number; from: number; to: number; direction: "forward" | "backward" } | null>(null);
  spanRef.current = span;
  const lines = value.split("\n");
  fields.current.length = lines.length;
  const color = typeof style.color === "string" ? style.color : "currentColor";
  const fontFamily = typeof style.fontFamily === "string" ? style.fontFamily : "Roboto, sans-serif";

  useLayoutEffect(() => {
    const root = editor.current;
    if (!root) return;
    let width = -1;
    const fit = () => {
      for (const node of fields.current) {
        if (!node) continue;
        node.style.height = "0px";
        node.style.height = `${Math.max(line, node.scrollHeight)}px`;
      }
      if (fill) {
        root.style.height = "100%";
        root.style.overflowY = "auto";
        width = root.clientWidth;
        return;
      }
      root.style.height = "auto";
      const next = fittedArea(root.scrollHeight, min, max);
      root.style.height = `${next.height}px`;
      root.style.overflowY = next.scroll ? "auto" : "hidden";
      width = root.clientWidth;
      setBox((current) => (current.height === next.height && current.scroll === next.scroll ? current : next));
    };
    fit();
    const observer = new ResizeObserver(() => {
      if (root.clientWidth !== width) fit();
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [value, min, max, hot, labelState.visible, fill, line]);

  useLayoutEffect(() => {
    const next = place.current;
    if (!next) return;
    place.current = null;
    const node = fields.current[next.line];
    if (!node) return;
    node.focus();
    const caret = Math.max(0, Math.min(next.caret, node.value.length));
    node.setSelectionRange(caret, caret);
  }, [value]);

  useLayoutEffect(() => {
    if (!span) return;
    const node = fields.current[span.focus.line];
    if (!node) return;
    const body = lineBody(lines[span.focus.line] ?? "");
    const cover = lineCoverage(span.anchor, span.focus, span.focus.line, body.length);
    node.focus();
    if (!cover) {
      node.setSelectionRange(Math.min(span.focus.caret, body.length), Math.min(span.focus.caret, body.length));
    } else {
      const backward = span.focus.line < span.anchor.line || (span.focus.line === span.anchor.line && span.focus.caret < span.anchor.caret);
      node.setSelectionRange(cover.from, cover.to, backward ? "backward" : "forward");
    }
    if (!drag.current) node.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [span, value]);

  useLayoutEffect(() => {
    const range = pendingRange.current;
    if (!range) return;
    pendingRange.current = null;
    const node = fields.current[range.line];
    if (!node) return;
    node.focus();
    node.setSelectionRange(range.from, range.to, range.direction);
  });

  useEffect(() => () => stopDrag.current?.(), []);

  const areaHeight = fill ? "100%" : box.height;
  const painted = inset({ ...style, height: areaHeight }, label, labelState.visible);
  delete painted.padding;
  const focusAt = (index: number, caret: number) => {
    const node = fields.current[index];
    if (!node) return;
    node.focus();
    node.setSelectionRange(Math.max(0, Math.min(caret, node.value.length)), Math.max(0, Math.min(caret, node.value.length)));
  };
  const replaceWhole = (text: string) => {
    const next = normalizeChecks(text);
    setAllSelected(false);
    setSpan(null);
    if (next === value) return;
    const parts = next.split("\n");
    const last = Math.max(0, parts.length - 1);
    place.current = { line: last, caret: lineBody(parts[last] ?? "").length };
    onChange(next);
  };
  const beginDrag = (anchor: TextPoint, own: boolean) => {
    stopDrag.current?.();
    drag.current = { anchor };
    const move = (event: PointerEvent) => {
      const currentDrag = drag.current;
      if (!currentDrag || event.buttons !== 1) return;
      const root = editor.current;
      if (!root) return;
      const bounds = root.getBoundingClientRect();
      if (event.clientY < bounds.top + 28) root.scrollTop -= 16;
      else if (event.clientY > bounds.bottom - 28) root.scrollTop += 16;
      const hit = pointInLines(root, fields.current, event.clientX, event.clientY, line);
      if (!hit) return;
      const origin = fields.current[currentDrag.anchor.line];
      if (origin && origin.selectionStart !== origin.selectionEnd && hit.line !== currentDrag.anchor.line) {
        const backward = origin.selectionDirection === "backward";
        const caret = backward ? (origin.selectionEnd ?? currentDrag.anchor.caret) : (origin.selectionStart ?? currentDrag.anchor.caret);
        currentDrag.anchor = { line: currentDrag.anchor.line, caret };
      }
      const anchorPoint = currentDrag.anchor;
      if (samePoint(anchorPoint, hit)) return;
      if (hit.line === anchorPoint.line) {
        const node = fields.current[hit.line];
        if (!node) return;
        const rect = node.getBoundingClientRect();
        const outside = event.clientY < rect.top || event.clientY > rect.bottom || event.clientX > rect.right;
        if (!own && !outside && !spanRef.current) return;
        const from = Math.min(anchorPoint.caret, hit.caret);
        const to = Math.max(anchorPoint.caret, hit.caret);
        const direction = hit.caret < anchorPoint.caret ? "backward" : "forward";
        if (spanRef.current) {
          pendingRange.current = { line: hit.line, from, to, direction };
          setSpan(null);
          return;
        }
        if (document.activeElement !== node) node.focus();
        if (node.selectionStart !== from || node.selectionEnd !== to) node.setSelectionRange(from, to, direction);
        return;
      }
      setAllSelected(false);
      const current = spanRef.current;
      if (current && samePoint(current.anchor, anchorPoint) && samePoint(current.focus, hit)) return;
      setSpan({ anchor: anchorPoint, focus: hit });
    };
    const end = () => {
      drag.current = null;
      stopDrag.current = null;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
    };
    stopDrag.current = end;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  };
  const startAt = (index: number, caret: number, shiftKey: boolean, own = false) => {
    const node = fields.current[index];
    if (shiftKey) {
      const current = spanRef.current;
      const anchor = current
        ? current.anchor
        : allSelected
          ? { line: 0, caret: 0 }
          : {
              line: index,
              caret: node ? (node.selectionDirection === "backward" ? (node.selectionEnd ?? caret) : (node.selectionStart ?? caret)) : caret,
            };
      const focus = { line: index, caret };
      if (!current && anchor.line === index) return false;
      if (samePoint(anchor, focus)) {
        setSpan(null);
        focusAt(focus.line, focus.caret);
        return true;
      }
      setAllSelected(false);
      setSpan({ anchor, focus });
      return true;
    }
    if (spanRef.current) setSpan(null);
    if (allSelected) setAllSelected(false);
    beginDrag({ line: index, caret }, own);
    return false;
  };

  return (
    <FieldShell
      label={label}
      style={{ ...style, height: areaHeight }}
      area
      visible={labelState.visible}
      frame={fill ? { flex: "1 1 auto", minHeight: 0, height: "100%", display: "flex", flexDirection: "column" } : undefined}
    >
      <div
        ref={editor}
        className={allSelected ? "ah-check-editor is-all" : "ah-check-editor"}
        style={{
          ...painted,
          height: areaHeight,
          flex: fill ? "1 1 auto" : undefined,
          minHeight: fill ? 0 : undefined,
          paddingTop: AREA_PAD,
          paddingRight: 4,
          paddingBottom: AREA_PAD,
          lineHeight: `${line}px`,
          fontSize,
          fontFamily,
          color,
          overflowX: "hidden",
          overflowY: fill || box.scroll ? "auto" : "hidden",
          ["--check-paper" as string]: paper,
        }}
        onMouseDown={(event) => {
          if (event.button !== 0 || event.target !== event.currentTarget || event.detail > 1) return;
          event.preventDefault();
          const index = Math.max(0, lines.length - 1);
          const caret = lineBody(lines[index] ?? "").length;
          labelState.onFocus();
          setHot(index);
          focusAt(index, caret);
          startAt(index, caret, event.shiftKey);
        }}
      >
        {lines.map((lineText, index) => (
          <CheckLine
            key={index}
            index={index}
            lineText={lineText}
            hot={hot}
            line={line}
            color={color}
            fontSize={fontSize}
            fontFamily={fontFamily}
            label={label}
            allSelected={allSelected}
            cover={span ? lineCoverage(span.anchor, span.focus, index, lineBody(lineText).length) : null}
            shade={Boolean(span && span.focus.line !== index)}
            inputRef={(node) => {
              fields.current[index] = node;
            }}
            onFocus={() => {
              labelState.onFocus();
              setHot(index);
            }}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (next instanceof Node && editor.current?.contains(next)) return;
              const root = editor.current;
              window.setTimeout(() => {
                if (root?.contains(document.activeElement)) return;
                labelState.onBlur();
                setAllSelected(false);
                setSpan(null);
                setHot((current) => (current === index ? null : current));
                onCaret?.(null);
              }, 0);
            }}
            onStart={(caret, shiftKey, own) => startAt(index, caret, shiftKey, own)}
            marks={marksOnLine(value, taskMarks, index)}
            onOpenTask={onOpenTask}
            onMakeTask={onMakeTask ? () => onMakeTask(index) : undefined}
            onCaret={onCaret}
            onToggle={() => {
              setAllSelected(false);
              setSpan(null);
              onChange(toggleCheck(value, index));
            }}
            onText={(text, caret) => {
              if (allSelected || span) return;
              const next = replaceLineText(value, index, text, caret);
              if (next.place) place.current = { line: next.line, caret: next.caret };
              onChange(next.value);
            }}
            onCopy={(event) => {
              const text = span ? selectionText(value, span.anchor, span.focus) : allSelected ? value : null;
              if (text === null) return;
              event.preventDefault();
              event.clipboardData.setData("text/plain", text);
            }}
            onCut={(event) => {
              if (span) {
                event.preventDefault();
                event.clipboardData.setData("text/plain", selectionText(value, span.anchor, span.focus));
                const next = replaceSelection(value, span.anchor, span.focus, "");
                setSpan(null);
                place.current = { line: next.line, caret: next.caret };
                onChange(next.value);
                return;
              }
              if (!allSelected) return;
              event.preventDefault();
              event.clipboardData.setData("text/plain", value);
              replaceWhole("");
            }}
            onPaste={(event) => {
              if (span) {
                event.preventDefault();
                const next = replaceSelection(value, span.anchor, span.focus, event.clipboardData.getData("text/plain"));
                setSpan(null);
                place.current = { line: next.line, caret: next.caret };
                onChange(next.value);
                return;
              }
              if (!allSelected) return;
              event.preventDefault();
              replaceWhole(event.clipboardData.getData("text/plain"));
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              const plain = !event.altKey && !event.metaKey && !event.ctrlKey;
              const whole = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (event.code === "KeyA" || event.key.toLowerCase() === "a");
              const keep = (anchor: TextPoint, focus: TextPoint) => {
                if (samePoint(anchor, focus)) {
                  setSpan(null);
                  focusAt(focus.line, focus.caret);
                  return;
                }
                setAllSelected(false);
                setSpan({ anchor, focus });
              };
              if (whole) {
                event.preventDefault();
                const node = event.currentTarget;
                const caret = node.selectionStart ?? 0;
                node.setSelectionRange(caret, caret);
                setSpan(null);
                setAllSelected(true);
                return;
              }
              if (plain && event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
                const direction = event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1;
                if (allSelected) {
                  event.preventDefault();
                  const last = Math.max(0, lines.length - 1);
                  const anchor = { line: 0, caret: 0 };
                  const end = { line: last, caret: lineBody(lines[last] ?? "").length };
                  const moved = vertical
                    ? stepVertical(fields.current, lines, end, direction, line)
                    : stepHorizontal(lines, end, direction);
                  keep(anchor, moved);
                  return;
                }
                if (span) {
                  event.preventDefault();
                  const moved = vertical
                    ? stepVertical(fields.current, lines, span.focus, direction, line)
                    : stepHorizontal(lines, span.focus, direction);
                  keep(span.anchor, moved);
                  return;
                }
                const node = event.currentTarget;
                const backward = node.selectionDirection === "backward";
                const start = node.selectionStart ?? 0;
                const stop = node.selectionEnd ?? start;
                const focusCaret = backward ? start : stop;
                const anchorCaret = backward ? stop : start;
                if (!vertical) {
                  const leaving = direction < 0 ? focusCaret === 0 && index > 0 : focusCaret === lineBody(lineText).length && index < lines.length - 1;
                  if (!leaving) return;
                  event.preventDefault();
                  keep({ line: index, caret: anchorCaret }, stepHorizontal(lines, { line: index, caret: focusCaret }, direction));
                  return;
                }
                const points = caretPoints(node);
                const here = points[Math.max(0, Math.min(focusCaret, points.length - 1))] ?? { x: 0, y: 0 };
                const endY = points[points.length - 1]?.y ?? 0;
                const atEdge = direction < 0 ? here.y <= line / 2 : here.y >= endY - line / 2;
                const hasNeighbor = direction < 0 ? index > 0 : index < lines.length - 1;
                if (!atEdge || !hasNeighbor) return;
                event.preventDefault();
                keep({ line: index, caret: anchorCaret }, stepVertical(fields.current, lines, { line: index, caret: focusCaret }, direction, line));
                return;
              }
              if (span && plain) {
                if (event.key === "Backspace" || event.key === "Delete") {
                  event.preventDefault();
                  const next = replaceSelection(value, span.anchor, span.focus, "");
                  setSpan(null);
                  place.current = { line: next.line, caret: next.caret };
                  onChange(next.value);
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  const next = replaceSelection(value, span.anchor, span.focus, "\n");
                  setSpan(null);
                  place.current = { line: next.line, caret: next.caret };
                  onChange(next.value);
                  return;
                }
                if (!event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "Home")) {
                  event.preventDefault();
                  const [start] = orderedPoints(span.anchor, span.focus);
                  setSpan(null);
                  focusAt(start.line, start.caret);
                  return;
                }
                if (!event.shiftKey && (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "End")) {
                  event.preventDefault();
                  const finish = orderedPoints(span.anchor, span.focus)[1];
                  setSpan(null);
                  focusAt(finish.line, finish.caret);
                  return;
                }
                if (!event.shiftKey && event.key.length === 1) {
                  event.preventDefault();
                  const next = replaceSelection(value, span.anchor, span.focus, event.key);
                  setSpan(null);
                  place.current = { line: next.line, caret: next.caret };
                  onChange(next.value);
                  return;
                }
              }
              if (allSelected && plain) {
                if (event.key === "Backspace" || event.key === "Delete") {
                  event.preventDefault();
                  replaceWhole("");
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  replaceWhole("\n");
                  return;
                }
                if (event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "Home") {
                  event.preventDefault();
                  setAllSelected(false);
                  focusAt(0, 0);
                  return;
                }
                if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "End") {
                  event.preventDefault();
                  setAllSelected(false);
                  const last = Math.max(0, lines.length - 1);
                  focusAt(last, lineBody(lines[last] ?? "").length);
                  return;
                }
                if (event.key.length === 1) {
                  event.preventDefault();
                  replaceWhole(event.key);
                  return;
                }
              }
              if (event.altKey || event.metaKey || event.ctrlKey) return;
              const at = event.currentTarget.selectionStart;
              const end = event.currentTarget.selectionEnd;
              const body = lineBody(lineText);
              if (event.key === "Enter") {
                event.preventDefault();
                const next = breakLine(value, index, at, end, event.shiftKey);
                place.current = { line: next.line, caret: next.caret };
                onChange(next.value);
                return;
              }
              if (event.shiftKey) return;
              if (event.key === "Backspace" && at === 0 && end === 0) {
                const next = removeMarkOrMerge(value, index);
                if (!next) return;
                event.preventDefault();
                place.current = { line: next.line, caret: next.caret };
                onChange(next.value);
                return;
              }
              if (event.key === "Delete" && at === end && at === body.length) {
                const next = mergeForward(value, index);
                if (!next) return;
                event.preventDefault();
                place.current = { line: next.line, caret: next.caret };
                onChange(next.value);
                return;
              }
              if ((event.key === "ArrowLeft" || event.key === "ArrowUp") && at === 0 && end === 0 && index > 0) {
                event.preventDefault();
                focusAt(index - 1, lineBody(lines[index - 1] ?? "").length);
                return;
              }
              if ((event.key === "ArrowRight" || event.key === "ArrowDown") && at === end && at === body.length && index < lines.length - 1) {
                event.preventDefault();
                focusAt(index + 1, 0);
              }
            }}
          />
        ))}
      </div>
    </FieldShell>
  );
}

function marksOnLine(
  value: string,
  marks: { start: number; end: number; taskId: string; blockId: string }[],
  index: number,
) {
  const lines = value.split("\n");
  let offset = 0;
  for (let line = 0; line < index; line += 1) offset += (lines[line]?.length ?? 0) + 1;
  const raw = lines[index] ?? "";
  const prefix = raw.length - lineBody(raw).length;
  const lineEnd = offset + raw.length;
  return marks.flatMap((mark) => {
    if (mark.end <= offset || mark.start >= lineEnd) return [];
    const start = Math.max(mark.start, offset) - offset - prefix;
    const end = Math.min(mark.end, lineEnd) - offset - prefix;
    if (end <= start) return [];
    return [{ ...mark, start, end }];
  });
}

function paintBody(
  body: string,
  marks: { start: number; end: number; taskId: string; blockId: string; done?: boolean }[],
  onOpenTask?: (taskId: string, anchor: HTMLElement) => void,
) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  const sorted = marks.filter((mark) => mark.end > mark.start).sort((left, right) => left.start - right.start);
  sorted.forEach((mark, index) => {
    const start = Math.max(mark.start, cursor);
    if (start > cursor) nodes.push(...httpNodes(body.slice(cursor, start), `t${index}`));
    if (mark.end > start) {
      nodes.push(
        createElement(
          "span",
          {
            key: `m${index}`,
            role: "link",
            className: mark.done ? "ah-task-link is-done" : "ah-task-link",
            "data-block": mark.blockId,
            onPointerDown: (event: ReactPointerEvent<HTMLSpanElement>) => {
              event.stopPropagation();
            },
            onClick: (event: ReactMouseEvent<HTMLSpanElement>) => {
              event.preventDefault();
              event.stopPropagation();
              onOpenTask?.(mark.taskId, event.currentTarget);
            },
          },
          body.slice(start, mark.end),
        ),
      );
    }
    cursor = Math.max(cursor, mark.end);
  });
  if (cursor < body.length) nodes.push(...httpNodes(body.slice(cursor), "end"));
  return nodes;
}

function httpNodes(text: string, key: string) {
  return descriptionLinks(text).map((part, index) =>
    part.kind === "link"
      ? createElement(
          "a",
          {
            key: `${key}-${index}`,
            href: part.url,
            target: "_blank",
            rel: "noopener noreferrer",
            onPointerDown: (event: ReactPointerEvent<HTMLAnchorElement>) => {
              event.preventDefault();
              event.stopPropagation();
            },
            onPointerUp: (event: ReactPointerEvent<HTMLAnchorElement>) => {
              event.preventDefault();
              event.stopPropagation();
              window.open(part.url, "_blank", "noopener,noreferrer");
            },
          },
          part.text,
        )
      : createElement("span", { key: `${key}-${index}` }, part.text),
  );
}

function CheckLine({
  index,
  lineText,
  hot,
  line,
  color,
  fontSize,
  fontFamily,
  label,
  allSelected,
  cover,
  shade,
  inputRef,
  onFocus,
  onBlur,
  marks = [],
  onOpenTask,
  onMakeTask,
  onCaret,
  onToggle,
  onText,
  onCopy,
  onCut,
  onPaste,
  onKeyDown,
  onStart,
}: {
  index: number;
  lineText: string;
  hot: number | null;
  line: number;
  color: string;
  fontSize: number;
  fontFamily: string;
  label: string;
  allSelected: boolean;
  cover: { from: number; to: number; full: boolean } | null;
  shade: boolean;
  inputRef: (node: HTMLTextAreaElement | null) => void;
  onFocus: () => void;
  onBlur: (event: { relatedTarget: EventTarget | null }) => void;
  marks?: { start: number; end: number; taskId: string; blockId: string; done?: boolean }[];
  onOpenTask?: (taskId: string, anchor: HTMLElement) => void;
  onMakeTask?: () => void;
  onCaret?: (caret: { line: number; caret: number; top: number; left: number } | null) => void;
  onToggle: () => void;
  onText: (text: string, caret: number) => void;
  onCopy: (event: ReactClipboardEvent<HTMLTextAreaElement>) => void;
  onCut: (event: ReactClipboardEvent<HTMLTextAreaElement>) => void;
  onPaste: (event: ReactClipboardEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
  onStart: (caret: number, shiftKey: boolean, own?: boolean) => boolean;
}) {
  const kind = checkOf(lineText);
  const body = lineBody(lineText);
  const parts = descriptionLinks(body);
  const linked = marks.some((mark) => mark.start < body.length && mark.end > 0);
  const showLinks = !allSelected && !cover && (parts.some((part) => part.kind === "link") || linked);
  const reportCaret = (node: HTMLTextAreaElement) => {
    const rect = node.getBoundingClientRect();
    onCaret?.({ line: index, caret: node.selectionStart ?? 0, top: rect.bottom + 4, left: rect.left });
  };
  const textStyle = { fontSize, lineHeight: `${line}px`, fontFamily, color };
  return (
    <div className={cover?.full ? "ah-check-row is-picked" : "ah-check-row"}>
      {kind && onMakeTask && !linked ? (
        <button
          type="button"
          className="ah-make-task"
          aria-label="Сделать задачей"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onMakeTask}
        >
          <span className="material-symbols-outlined" aria-hidden>add_task</span>
        </button>
      ) : null}
      {kind ? (
        <button
          type="button"
          className={kind === "done" ? "ah-check is-on" : "ah-check"}
          aria-label={kind === "done" ? "Снять отметку" : "Отметить"}
          aria-pressed={kind === "done"}
          tabIndex={-1}
          style={{ width: line, height: line, fontSize }}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={onToggle}
        >
          <span className="ah-check-box" aria-hidden="true">
            <span className="ah-check-mark" />
          </span>
        </button>
      ) : null}
      <div className="ah-check-line" style={textStyle}>
        {shade && cover && cover.from < cover.to ? (
          <div className="ah-check-select" aria-hidden style={textStyle}>
            <span>{body.slice(0, cover.from)}</span>
            <span className="ah-check-select-mark">{body.slice(cover.from, cover.to)}</span>
          </div>
        ) : null}
        {createElement("textarea", {
          ref: inputRef,
          className: "ah-select ah-area ah-check-input",
          "aria-label": index === 0 ? label : undefined,
          value: body,
          rows: 1,
          onFocus: (event: { currentTarget: HTMLTextAreaElement }) => {
            onFocus();
            reportCaret(event.currentTarget);
          },
          onBlur,
          onKeyDown,
          onCopy,
          onCut,
          onPaste,
          onPointerDown: (event: ReactPointerEvent<HTMLTextAreaElement>) => {
            if (event.button !== 0 || event.detail > 1) return;
            if (onStart(caretInField(event.currentTarget, event.clientX, event.clientY, line), event.shiftKey)) event.preventDefault();
          },
          onKeyUp: (event: ReactKeyboardEvent<HTMLTextAreaElement>) => reportCaret(event.currentTarget),
          onClick: (event: ReactMouseEvent<HTMLTextAreaElement>) => {
            const node = event.currentTarget;
            const caret = node.selectionStart ?? 0;
            const end = node.selectionEnd ?? caret;
            const mark = caret === end ? marks.find((item) => caret >= item.start && caret < item.end) : undefined;
            if (mark) {
              const link = node.parentElement?.querySelector<HTMLElement>(`.ah-task-link[data-block="${CSS.escape(mark.blockId)}"]`);
              onOpenTask?.(mark.taskId, link ?? node);
              return;
            }
            reportCaret(node);
          },
          onSelect: (event: { currentTarget: HTMLTextAreaElement }) => reportCaret(event.currentTarget),
          onChange: (event: { target: HTMLTextAreaElement }) => {
            onText(event.target.value, event.target.selectionStart ?? event.target.value.length);
            reportCaret(event.target);
          },
          style: {
            ...textStyle,
            color: showLinks ? "transparent" : color,
            caretColor: allSelected || (showLinks && hot !== index) ? "transparent" : color,
          },
        })}
        {showLinks ? (
          <div
            className="ah-check-links"
            style={textStyle}
            onPointerDown={(event) => {
              if (event.button !== 0 || event.detail > 1) return;
              if ((event.target as HTMLElement).closest("a, .ah-task-link")) return;
              event.preventDefault();
              const node = event.currentTarget.parentElement?.querySelector("textarea");
              if (!(node instanceof HTMLTextAreaElement)) return;
              const caret = caretInField(node, event.clientX, event.clientY, line);
              node.focus();
              node.setSelectionRange(caret, caret);
              onStart(caret, event.shiftKey, true);
            }}
          >
            {paintBody(body, marks, onOpenTask)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function dayLabel(iso: string | null): string {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function openSiyuan(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}
