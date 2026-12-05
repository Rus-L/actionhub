import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { Palette } from "../../theme/tokens";
import {
  clockLabel,
  durationChoices,
  durationFromEnd,
  durationLength,
  parseClock,
  startMarks,
} from "./eventTime";
import { DateMenu } from "./dayCalendar";
import { placeStepMenu } from "./placeStepMenu";

export function WhenRow({
  start,
  duration,
  colors,
  style,
  onStart,
  onDuration,
  date,
  onDate,
  dateAfter = false,
  dateLabel,
  lockEnd = false,
  extras,
  weekStart = 1,
}: {
  start: number;
  duration: number;
  colors: Palette;
  style: CSSProperties;
  onStart: (minutes: number) => void;
  onDuration: (minutes: number) => void;
  date?: string;
  onDate?: (date: string) => void;
  dateAfter?: boolean;
  dateLabel?: string;
  lockEnd?: boolean;
  extras?: ReactNode;
  weekStart?: number;
}) {
  const end = clockLabel(start + duration);
  const startList = startMarks();
  const lengths = durationChoices();
  const dateField =
    date !== undefined && onDate ? (
      <DateMenu
        value={date}
        weekStart={weekStart}
        colors={colors}
        fontSize={typeof style.fontSize === "number" ? style.fontSize : 14}
        style={{ ...style, margin: dateAfter ? "0 0 0 8px" : "0 8px 0 0" }}
        label={dateLabel}
        onChange={onDate}
      />
    ) : null;
  return (
    <div className="when-row field-row" style={{ color: colors.text }}>
      <span className="material-symbols-outlined field-row-icon" aria-hidden="true">
        schedule
      </span>
      <div className="when-cluster">
        {dateAfter ? null : dateField}
        <ClockField
          label="Начало"
          shown={clockLabel(start)}
          colors={colors}
          style={style}
          menuWidth={148}
          options={startList.map((mark) => ({
            minutes: mark,
            main: clockLabel(mark),
            selected: mark === start,
            anchor: mark === nearest(startList, start),
          }))}
          onPick={onStart}
          onCommit={(text) => {
            const parsed = parseClock(text);
            if (parsed === null) return false;
            onStart(parsed);
            return true;
          }}
        />
        <span className="when-dash" aria-hidden="true">
          –
        </span>
        {lockEnd ? (
          <span
            className="when-clock"
            aria-label="Окончание"
            style={{
              fontSize: style.fontSize,
              fontFamily: "Roboto, sans-serif",
              lineHeight: style.lineHeight ?? "normal",
              height: style.height,
              color: style.color,
              display: "inline-flex",
              alignItems: "center",
              padding: "0 4px",
            }}
          >
            {end}
          </span>
        ) : <ClockField
          label="Окончание"
          shown={end}
          colors={colors}
          style={style}
          menuWidth={176}
          options={lengths.map((mark) => ({
            minutes: mark,
            main: durationLength(mark),
            end: `(${clockLabel(start + mark)})`,
            selected: mark === duration,
            anchor: mark === nearest(lengths, duration),
          }))}
          onPick={onDuration}
          onCommit={(text) => {
            const parsed = parseClock(text);
            if (parsed === null) return false;
            onDuration(durationFromEnd(start, parsed));
            return true;
          }}
        />}
        {dateAfter ? dateField : null}
      </div>
      {extras}
    </div>
  );
}

function nearest(marks: number[], value: number): number {
  return marks.reduce((best, mark) => (Math.abs(mark - value) < Math.abs(best - value) ? mark : best));
}

function ClockField({
  label,
  shown,
  colors,
  style,
  menuWidth,
  options,
  onPick,
  onCommit,
}: {
  label: string;
  shown: string;
  colors: Palette;
  style: CSSProperties;
  menuWidth: number;
  options: { minutes: number; main: string; end?: string; selected: boolean; anchor: boolean }[];
  onPick: (minutes: number) => void;
  onCommit: (text: string) => boolean;
}) {
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const picked = useRef(false);
  const skipBlur = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seen = useRef(shown);
  const parentChanged = seen.current !== shown;
  if (parentChanged) {
    seen.current = shown;
    skipBlur.current = true;
  }
  useLayoutEffect(() => {
    setText(shown);
    skipBlur.current = false;
    const node = inputRef.current;
    if (!node || document.activeElement === node) return;
    node.style.setProperty("field-sizing", "fixed");
    node.value = shown;
    void node.offsetWidth;
    node.style.setProperty("field-sizing", "content");
  }, [shown]);
  return (
    <StepMenu
      label={label}
      colors={colors}
      menuWidth={menuWidth}
      options={options}
      open={open}
      onClose={() => setOpen(false)}
      onPick={(minutes) => {
        picked.current = true;
        onPick(minutes);
      }}
    >
      <input
        ref={inputRef}
        className="ah-select when-clock"
        aria-label={label}
        inputMode="numeric"
        size={5}
        value={focused && !parentChanged ? text : shown}
        style={{ ...style, width: "fit-content", minWidth: "4.6ch", maxWidth: "8ch", flex: "none", display: "block", padding: "0 4px", margin: 0, boxSizing: "content-box", fieldSizing: "content" }}
        onFocus={(event) => {
          setFocused(true);
          setText(shown);
          setOpen(true);
          const input = event.currentTarget;
          window.setTimeout(() => input.select(), 0);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setFocused(false);
          if (picked.current) {
            picked.current = false;
            return;
          }
          if (skipBlur.current) {
            skipBlur.current = false;
            setText(shown);
            return;
          }
          if (!onCommit(text)) setText(shown);
        }}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          onCommit(next);
        }}
      />
    </StepMenu>
  );
}

function StepMenu({
  label,
  colors,
  menuWidth,
  options,
  open,
  onClose,
  onPick,
  children,
}: {
  label: string;
  colors: Palette;
  menuWidth: number;
  options: { minutes: number; main: string; end?: string; selected: boolean; anchor: boolean }[];
  open: boolean;
  onClose: () => void;
  onPick: (minutes: number) => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const jumped = useRef(false);
  closeRef.current = onClose;
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);

  useEffect(() => {
    if (!open || !root.current) return;
    const place = () => {
      const rect = root.current?.getBoundingClientRect();
      if (!rect) return;
      setBox(
        placeStepMenu({
          fieldTop: rect.top,
          fieldBottom: rect.bottom,
          fieldLeft: rect.left,
          menuWidth,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }),
      );
    };
    place();
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target === menu.current || (target instanceof Node && menu.current?.contains(target))) return;
      place();
    };
    const close = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (target === root.current || root.current?.contains(target)) return;
      if (target === menu.current || menu.current?.contains(target)) return;
      closeRef.current();
    };
    const leave = () => {
      window.setTimeout(() => {
        const active = document.activeElement;
        if (root.current?.contains(active) || menu.current?.contains(active)) return;
        closeRef.current();
      }, 0);
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("mousedown", close, true);
    root.current.addEventListener("focusout", leave);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("mousedown", close, true);
      root.current?.removeEventListener("focusout", leave);
    };
  }, [open, menuWidth]);

  useEffect(() => {
    if (!open) {
      jumped.current = false;
      return;
    }
    if (!box || jumped.current || !menu.current) return;
    const node =
      menu.current.querySelector("[data-selected='true']") ?? menu.current.querySelector("[data-anchor='true']");
    node?.scrollIntoView({ block: "nearest" });
    jumped.current = true;
  }, [open, box]);

  return (
    <div
      ref={root}
      className="step-field"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      {children}
      {open && box
        ? createPortal(
            <div
              ref={menu}
              className="choice-menu choice-menu-fit"
              role="listbox"
              aria-label={label}
              style={{
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                maxHeight: box.maxHeight,
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
              }}
            >
              {options.map((option) => (
                <button
                  key={option.minutes}
                  type="button"
                  role="option"
                  aria-selected={option.selected}
                  data-selected={option.selected ? "true" : "false"}
                  data-anchor={option.anchor ? "true" : "false"}
                  className="choice-option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onPick(option.minutes);
                    onClose();
                    root.current?.querySelector("input")?.blur();
                  }}
                >
                  <span>
                    {option.main}
                    {option.end ? <span className="choice-option-aside">{option.end}</span> : null}
                  </span>
                  <span className="material-symbols-outlined choice-check" aria-hidden="true">
                    {option.selected ? "check" : ""}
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
