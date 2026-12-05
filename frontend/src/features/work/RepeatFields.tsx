import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { View } from "react-native";

import type { Palette } from "../../theme/tokens";
import { orderedWeekdays } from "../../shared/week";
import { MonthNumbers, WeekNames } from "../calendar/dayCalendar";
import { placeStepMenu } from "../calendar/placeStepMenu";
import { parseRepeat, repeatRule, repeatSummary, WEEKDAYS, type RepeatParts } from "../tasks/repeat";
import { NativeSelect } from "./controls";

export function RepeatFields({
  rule,
  input,
  onChange,
  seed,
  label = "Повтор",
  weekdays = "one",
}: {
  rule: string | null;
  input: CSSProperties;
  onChange: (rule: string | null) => void;
  seed?: RepeatParts;
  label?: string;
  weekdays?: "one" | "many";
}) {
  const parts = parseRepeat(rule);
  function update(next: RepeatParts) {
    onChange(repeatRule(next));
  }
  return (
    <View style={{ gap: 4 }}>
      <NativeSelect
        label={label}
        value={parts.freq}
        onChange={(value) => {
          const freq = value as RepeatParts["freq"];
          if (!parts.freq && freq && seed) update({ ...seed, freq });
          else update({ ...parts, freq });
        }}
        style={input}
        options={[
          { value: "", label: "Нет" },
          { value: "DAILY", label: "Каждый день" },
          { value: "WEEKLY", label: "Каждую неделю" },
          { value: "MONTHLY", label: "Каждый месяц" },
          { value: "YEARLY", label: "Каждый год" },
        ]}
      />
      {parts.freq === "WEEKLY" && weekdays === "many" ? (
        <div role="group" aria-label="Дни недели" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {orderedWeekdays(1).map((item) => {
            const on = parts.days.includes(item.code);
            const full = WEEKDAYS.find((day) => day.value === item.code)?.label ?? item.chip;
            return (
              <button
                key={item.code}
                type="button"
                aria-pressed={on}
                aria-label={full}
                onClick={() => {
                  const next = on ? parts.days.filter((day) => day !== item.code) : [...parts.days, item.code];
                  if (next.length === 0) return;
                  update({ ...parts, day: next[0], days: next });
                }}
                style={{
                  minWidth: 32,
                  height: 28,
                  padding: "0 6px",
                  borderRadius: 8,
                  border: on ? "1px solid currentColor" : "1px solid transparent",
                  background: on ? "color-mix(in srgb, currentColor 16%, transparent)" : "transparent",
                  color: "inherit",
                  fontFamily: "Roboto, sans-serif",
                  fontSize: typeof input.fontSize === "number" ? input.fontSize : 14,
                  cursor: "pointer",
                }}
              >
                {item.chip}
              </button>
            );
          })}
        </div>
      ) : null}
      {parts.freq === "WEEKLY" && weekdays === "one" ? (
        <NativeSelect
          label="День недели"
          value={parts.day}
          onChange={(day) => update({ ...parts, day, days: [day] })}
          style={input}
          options={WEEKDAYS}
        />
      ) : null}
      {parts.freq === "MONTHLY" ? (
        <NativeSelect
          label="Число месяца"
          value={parts.monthDay}
          onChange={(monthDay) => update({ ...parts, monthDay })}
          style={input}
          options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }))}
        />
      ) : null}
      {parts.freq ? (
        <input
          type="time"
          aria-label="Время повтора"
          value={parts.time}
          onChange={(event) => update({ ...parts, time: event.target.value || "09:00" })}
          style={input}
        />
      ) : null}
    </View>
  );
}

const TASK_FREQS: { value: RepeatParts["freq"]; label: string }[] = [
  { value: "", label: "Нет" },
  { value: "DAILY", label: "Каждый день" },
  { value: "WEEKLY", label: "Каждую неделю" },
  { value: "MONTHLY", label: "Каждый месяц" },
  { value: "YEARLY", label: "Каждый год" },
];

const EVENT_FREQS: { value: RepeatParts["freq"]; label: string }[] = [
  { value: "", label: "Нет" },
  { value: "DAILY", label: "Ежедневно" },
  { value: "WEEKLY", label: "Еженедельно" },
  { value: "MONTHLY", label: "Ежемесячно" },
  { value: "YEARLY", label: "Ежегодно" },
];

export function RepeatRow({
  rule,
  onChange,
  seed,
  colors,
  style,
  weekdays = "one",
  weekStart = 1,
  anchorDate,
}: {
  rule: string | null;
  onChange: (rule: string | null) => void;
  seed: RepeatParts;
  colors: Palette;
  style: CSSProperties;
  weekdays?: "one" | "many";
  weekStart?: number;
  anchorDate: string;
}) {
  const parts = parseRepeat(rule);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);
  const eventRow = weekdays === "many";
  const summary = repeatSummary(rule, weekdays, eventRow ? "event" : "task", weekStart);
  const days = orderedWeekdays(weekStart);
  const [anchorYear, anchorMonth] = anchorDate.split("-").map(Number);
  const freqs = eventRow ? EVENT_FREQS : TASK_FREQS;
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;

  function commit(next: RepeatParts) {
    onChange(repeatRule({ ...next, time: seed.time || next.time }));
  }

  function pickFreq(freq: RepeatParts["freq"]) {
    if (!freq) {
      onChange(null);
      setOpen(false);
      return;
    }
    const day = parts.freq === "WEEKLY" ? parts.day : seed.day;
    const days = parts.freq === "WEEKLY" ? parts.days : seed.days.length ? seed.days : [seed.day];
    const next: RepeatParts = {
      freq,
      day,
      days: freq === "WEEKLY" && weekdays === "one" ? [day] : days,
      month: freq === "YEARLY" ? seed.month : parts.month,
      monthDay: freq === "YEARLY" ? seed.monthDay : parts.freq === "MONTHLY" ? parts.monthDay : seed.monthDay,
      time: seed.time,
    };
    commit(next);
    if (freq === "DAILY" || freq === "YEARLY") setOpen(false);
  }

  function toggleDay(code: string) {
    if (weekdays === "one") {
      commit({ ...parts, freq: "WEEKLY", day: code, days: [code] });
      return;
    }
    const selected = parts.days.includes(code);
    const next = selected ? parts.days.filter((day) => day !== code) : [...parts.days, code];
    if (next.length === 0) return;
    commit({ ...parts, freq: "WEEKLY", day: next[0], days: next });
  }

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
          menuWidth: 280,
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

  return (
    <div
      ref={root}
      className="field-row"
      style={{ color: colors.text }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <button
        type="button"
        className="repeat-line"
        aria-label={summary ? `Повтор: ${summary}` : "Повтор"}
        aria-expanded={open}
        aria-haspopup="listbox"
        style={{ fontSize, fontFamily: "Roboto, sans-serif" }}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="material-symbols-outlined field-row-icon" aria-hidden="true">
          repeat
        </span>
        <span className="repeat-summary">{summary}</span>
      </button>
      {open && box
        ? createPortal(
            <div
              ref={menu}
              className="choice-menu choice-menu-wide"
              role="listbox"
              aria-label="Повтор"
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
              {freqs.map((item) => (
                <div key={item.value || "none"}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={parts.freq === item.value}
                    className="choice-option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pickFreq(item.value)}
                  >
                    <span>{item.label}</span>
                    <span className="material-symbols-outlined choice-check" aria-hidden="true">
                      {parts.freq === item.value ? "check" : ""}
                    </span>
                  </button>
                  {item.value === "WEEKLY" && parts.freq === "WEEKLY" ? (
                    <div className="repeat-days" role="group" aria-label="Дни недели">
                      {days.map((itemDay) => {
                        const on = weekdays === "many" ? parts.days.includes(itemDay.code) : parts.day === itemDay.code;
                        const full = WEEKDAYS.find((day) => day.value === itemDay.code)?.label ?? itemDay.chip;
                        return (
                          <button
                            key={itemDay.code}
                            type="button"
                            aria-pressed={on}
                            aria-label={full}
                            className={on ? "repeat-day is-selected" : "repeat-day"}
                            style={{
                              color: on ? colors.onButton : colors.text,
                              background: on ? colors.button : undefined,
                              fontSize,
                            }}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => toggleDay(itemDay.code)}
                          >
                            {itemDay.chip}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {item.value === "MONTHLY" && parts.freq === "MONTHLY" ? (
                    <>
                      <WeekNames weekStart={weekStart} fontSize={fontSize} />
                      <MonthNumbers
                        year={anchorYear}
                        month={anchorMonth}
                        weekStart={weekStart}
                        selected={parts.monthDay}
                        fontSize={fontSize}
                        colors={colors}
                        onPick={(monthDay) => commit({ ...parts, freq: "MONTHLY", monthDay })}
                      />
                    </>
                  ) : null}
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
