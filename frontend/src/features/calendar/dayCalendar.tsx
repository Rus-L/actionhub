import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { deadlineColor, deadlineHeat } from "../../shared/deadline";
import { addMonths, formatMonth, leadingBlanks, monthCells, orderedWeekdays } from "../../shared/week";
import { dark, type Palette } from "../../theme/tokens";
import { placeStepMenu } from "./placeStepMenu";

const DAY_MENU_WIDTH = 280;
const DAY_MENU_HEIGHT = 340;
const TODAY = "#C62828";
const ON_TODAY = "#F4F5F6";

export function WeekNames({ weekStart, fontSize }: { weekStart: number; fontSize: number }) {
  return (
    <div className="repeat-week" aria-hidden="true">
      {orderedWeekdays(weekStart).map((day) => (
        <span key={day.code} className="repeat-week-name" style={{ fontSize }}>
          {day.short}
        </span>
      ))}
    </div>
  );
}

export function MonthNumbers({
  year,
  month,
  weekStart,
  selected,
  fontSize,
  colors,
  onPick,
}: {
  year: number;
  month: number;
  weekStart: number;
  selected: string;
  fontSize: number;
  colors: Palette;
  onPick: (day: string) => void;
}) {
  const blanks = leadingBlanks(year, month, weekStart);
  return (
    <div className="repeat-month" role="group" aria-label="Число месяца">
      {Array.from({ length: blanks }, (_, index) => (
        <span key={`blank-${index}`} className="repeat-blank" />
      ))}
      {Array.from({ length: 31 }, (_, index) => {
        const monthDay = String(index + 1);
        const on = selected === monthDay;
        return (
          <button
            key={monthDay}
            type="button"
            aria-pressed={on}
            aria-label={monthDay}
            className={on ? "repeat-day is-selected" : "repeat-day"}
            style={{
              color: on ? colors.onButton : colors.text,
              background: on ? colors.button : undefined,
              fontSize,
            }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(monthDay)}
          >
            {monthDay}
          </button>
        );
      })}
    </div>
  );
}

function numericDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

export function DateMenu({
  value,
  weekStart,
  colors,
  fontSize,
  style,
  onChange,
  label = "Дата начала",
}: {
  value: string;
  weekStart: number;
  colors: Palette;
  fontSize: number;
  style: CSSProperties;
  onChange: (day: string) => void;
  label?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(value.slice(0, 7));
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);
  const days = monthCells(`${cursor}-01`, weekStart);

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
          menuWidth: DAY_MENU_WIDTH,
          preferredHeight: DAY_MENU_HEIGHT,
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

  function shift(count: number) {
    setCursor(addMonths(`${cursor}-01`, count).slice(0, 7));
  }

  return (
    <div
      ref={root}
      className="step-field"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <button
        type="button"
        className="when-date"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        style={{ ...style, width: "auto", flex: "none", padding: "0 4px", margin: style.margin ?? "0 8px 0 0", background: "transparent", color: "inherit", fontFamily: "Roboto, sans-serif" }}
        onClick={() => {
          setCursor(value.slice(0, 7));
          setOpen((current) => !current);
        }}
      >
        {numericDate(value)}
      </button>
      {open && box
        ? createPortal(
            <div
              ref={menu}
              className="step-menu day-menu"
              role="dialog"
              aria-label={label}
              style={{
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                width: DAY_MENU_WIDTH,
                maxHeight: box.maxHeight,
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
              }}
            >
              <div className="day-nav">
                <button type="button" className="day-nav-button" aria-label="Предыдущий месяц" style={{ color: colors.text }} onMouseDown={(event) => event.preventDefault()} onClick={() => shift(-1)}>
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                </button>
                <span style={{ fontSize, fontFamily: "Roboto, sans-serif" }}>{formatMonth(`${cursor}-01`)}</span>
                <button type="button" className="day-nav-button" aria-label="Следующий месяц" style={{ color: colors.text }} onMouseDown={(event) => event.preventDefault()} onClick={() => shift(1)}>
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                </button>
              </div>
              <WeekNames weekStart={weekStart} fontSize={fontSize} />
              <div className="repeat-month">
                {days.map((day) => {
                  const on = day === value;
                  const outside = day.slice(0, 7) !== cursor;
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      aria-label={day}
                      className={on ? "repeat-day is-selected" : "repeat-day"}
                      style={{
                        color: on ? colors.onButton : colors.text,
                        opacity: outside && !on ? 0.38 : 1,
                        background: on ? colors.button : undefined,
                        fontSize,
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        onChange(day);
                        setOpen(false);
                      }}
                    >
                      {Number(day.slice(8, 10))}
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function labelPad(label: string, fontSize: number) {
  return Math.ceil(label.length * fontSize * 0.62) + 16;
}

export function DeadlineField({
  value,
  today,
  weekStart,
  colors,
  style,
  plain = false,
  onChange,
}: {
  value: string;
  today: string;
  weekStart: number;
  colors: Palette;
  style: CSSProperties;
  plain?: boolean;
  onChange: (day: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState((value || today).slice(0, 7));
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const heat = value && !plain ? deadlineHeat(value, today) : null;
  const dateColor = heat ? deadlineColor(heat, colors.background === dark.background) : undefined;
  const days = monthCells(`${cursor}-01`, weekStart);
  const shell = {
    "--field-h": typeof style.height === "number" ? `${style.height}px` : "40px",
    "--field-hint": typeof style.color === "string" ? style.color : "currentColor",
    "--field-label-size": `${Math.max(12, fontSize - 1)}px`,
  } as CSSProperties;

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
          menuWidth: DAY_MENU_WIDTH,
          preferredHeight: DAY_MENU_HEIGHT,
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

  function shift(count: number) {
    setCursor(addMonths(`${cursor}-01`, count).slice(0, 7));
  }

  return (
    <div
      ref={root}
      className="field-shell"
      style={shell}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }}
    >
      {value ? null : <span className="field-shell-label">Дедлайн</span>}
      <button
        type="button"
        className="ah-select"
        aria-label="Дедлайн"
        aria-expanded={open}
        aria-haspopup="dialog"
        style={{
          ...style,
          margin: 0,
          paddingLeft: value ? 8 : labelPad("Дедлайн", fontSize),
          textAlign: "left",
          cursor: "pointer",
          color: dateColor ?? style.color,
        }}
        onClick={() => {
          setCursor((value || today).slice(0, 7));
          setOpen((current) => !current);
        }}
      >
        {value ? numericDate(value) : ""}
      </button>
      {open && box
        ? createPortal(
            <div
              ref={menu}
              className="step-menu day-menu"
              role="dialog"
              aria-label="Дедлайн"
              style={{
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                width: DAY_MENU_WIDTH,
                maxHeight: box.maxHeight,
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
              }}
            >
              <div className="day-nav">
                <button type="button" className="day-nav-button" aria-label="Предыдущий месяц" style={{ color: colors.text }} onMouseDown={(event) => event.preventDefault()} onClick={() => shift(-1)}>
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                </button>
                <span style={{ fontSize, fontFamily: "Roboto, sans-serif" }}>{formatMonth(`${cursor}-01`)}</span>
                <button type="button" className="day-nav-button" aria-label="Следующий месяц" style={{ color: colors.text }} onMouseDown={(event) => event.preventDefault()} onClick={() => shift(1)}>
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                </button>
              </div>
              <WeekNames weekStart={weekStart} fontSize={fontSize} />
              <div className="repeat-month">
                {days.map((day) => {
                  const on = day === value;
                  const current = day === today;
                  const outside = day.slice(0, 7) !== cursor;
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      aria-current={current ? "date" : undefined}
                      aria-label={day}
                      className={on ? "repeat-day is-selected" : current ? "repeat-day is-today" : "repeat-day"}
                      style={{
                        color: on ? colors.onButton : current ? ON_TODAY : colors.text,
                        opacity: outside && !on && !current ? 0.38 : 1,
                        background: on ? colors.button : current ? TODAY : undefined,
                        boxShadow: on && current ? `inset 0 0 0 2px ${TODAY}` : undefined,
                        fontSize,
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        onChange(day);
                        setOpen(false);
                      }}
                    >
                      {Number(day.slice(8, 10))}
                    </button>
                  );
                })}
              </div>
              {value ? (
                <button
                  type="button"
                  className="day-clear"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                >
                  Очистить
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
