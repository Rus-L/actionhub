import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { ApiError } from "../../api/client";
import { listReminders, saveReminder, type Reminder } from "../../api/notices";
import type { Palette } from "../../theme/tokens";
import { minuteLabel, minuteOptions } from "../calendar/minuteLabel";
import { placeStepMenu } from "../calendar/placeStepMenu";
import { ChoiceField } from "./controls";

const LIMIT = 8;

export type ReminderPlan = {
  mode: "default" | "off" | "offsets";
  offsets?: { value: number; unit: "minute" | "hour" }[];
};

export function ReminderFields({
  objectId,
  blockId = null,
  colors,
  input,
  defaultMinutes,
  onPending,
}: {
  objectId: string | null;
  blockId?: string | null;
  colors: Palette;
  input: CSSProperties;
  defaultMinutes: number;
  onPending?: (plan: ReminderPlan) => void;
}) {
  const [rows, setRows] = useState<Reminder[]>([]);
  const [draft, setDraft] = useState<ReminderChip[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const picture = offsetPicture(rows, blockId, defaultMinutes);
  const values = draft ?? picture;
  const latest = useRef(values);
  latest.current = values;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const closing = useRef(false);
  const fontSize = typeof input.fontSize === "number" ? input.fontSize : 14;
  const caption = reminderCaption(values);

  useEffect(() => {
    if (!objectId) return;
    let live = true;
    void listReminders(objectId)
      .then((found) => {
        if (!live) return;
        setRows(found);
      })
      .catch((caught: unknown) => {
        if (live) setError(caught instanceof ApiError ? caught.message : "Не удалось загрузить напоминание");
      });
    return () => {
      live = false;
    };
  }, [objectId, blockId, defaultMinutes]);

  useEffect(() => {
    if (!open || !summary.current) return;
    const place = () => {
      const rect = summary.current?.getBoundingClientRect();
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
      if (target instanceof Element && target.closest(".choice-menu")) return;
      if (root.current?.contains(target) || menu.current?.contains(target)) return;
      void closeMenu();
    };
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", close, true);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", close, true);
    };
  }, [open]);

  async function persist(body: {
    mode: "default" | "off" | "offsets";
    offsets?: { value: number; unit: "minute" | "hour" }[];
  }) {
    if (!objectId) return false;
    setError("");
    try {
      await saveReminder({ object_id: objectId, block_id: blockId, ...body });
      const found = await listReminders(objectId);
      setRows(found);
      setDraft(null);
      return true;
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось сохранить напоминание");
      return false;
    }
  }

  async function commit(next: ReminderChip[]) {
    const items: number[] = [];
    for (const item of next) {
      if (!Number.isInteger(item.minutes) || item.minutes < 1 || item.minutes > 24 * 60) {
        setError("Напоминание — от 1 до 1440 минут");
        return false;
      }
      if (!items.includes(item.minutes)) items.push(item.minutes);
    }
    if (items.length > LIMIT) {
      setError("Не больше 8 напоминаний");
      return false;
    }
    const plan = reminderPlan(items, defaultMinutes);
    if (!objectId) {
      onPending?.(plan);
      setError("");
      setDraft(items.map((minutes) => ({ minutes })));
      return true;
    }
    if (plan.mode === "off") return persist({ mode: "off" });
    if (plan.mode === "default") return persist({ mode: "default" });
    return persist({ mode: "offsets", offsets: plan.offsets });
  }

  async function closeMenu() {
    if (closing.current) return;
    closing.current = true;
    const pending = draftRef.current;
    if (pending) {
      const ok = await commit(pending);
      closing.current = false;
      if (!ok) return;
    } else {
      closing.current = false;
    }
    setOpen(false);
  }

  function stopEscape(event: { key: string; preventDefault: () => void; stopPropagation: () => void }) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    event.stopPropagation();
    void closeMenu();
  }

  const fieldBorder = { borderColor: colors.outline };

  return (
    <div ref={root} style={{ flex: 1, minWidth: 0 }} onKeyDown={stopEscape}>
      <div className="reminder-line" style={{ color: colors.text, fontSize, fontFamily: "Roboto, sans-serif" }}>
        <button
          ref={summary}
          type="button"
          className="reminder-summary"
          aria-expanded={open}
          aria-label={caption || "Напоминания"}
          onClick={() => {
            if (open) void closeMenu();
            else setOpen(true);
          }}
        >
          {caption}
        </button>
      </div>
      {!open && error ? (
        <div style={{ color: colors.danger, fontFamily: "Roboto, sans-serif", fontSize }}>{error}</div>
      ) : null}
      {open && box
        ? createPortal(
            <div
              ref={menu}
              className="step-menu reminder-editor"
              style={{
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                width: 280,
                maxHeight: box.maxHeight,
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
                fontSize,
                fontFamily: "Roboto, sans-serif",
              }}
              onKeyDown={stopEscape}
            >
              {values.map((value, index) => (
                <div key={index} className="reminder-edit-row">
                  <div className="reminder-unit-field">
                    <ChoiceField
                      label="За сколько"
                      value={String(value.minutes)}
                      colors={colors}
                      style={{
                        ...fieldBorder,
                        width: "100%",
                        height: 32,
                        padding: "0 8px",
                        fontSize,
                        fontFamily: "Roboto, sans-serif",
                        color: colors.text,
                        background: "transparent",
                        border: `1px solid ${colors.outline}`,
                        borderRadius: 8,
                      }}
                      options={minuteOptions(24 * 60, value.minutes)}
                      onChange={(picked) => {
                        const next = latest.current.map((item) => ({ ...item }));
                        next[index] = { minutes: Number(picked) };
                        latest.current = next;
                        setDraft(next);
                        void commit(next);
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="reminder-icon-button"
                    aria-label="Убрать напоминание"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      const next = latest.current.filter((_, item) => item !== index);
                      latest.current = next;
                      setDraft(next);
                      void commit(next);
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              {values.length < LIMIT ? (
                <button
                  type="button"
                  className="when-plus reminder-plus"
                  aria-label="Добавить напоминание"
                  onClick={() => {
                    const next = [...latest.current, { minutes: unusedMinutes(latest.current, defaultMinutes) }];
                    latest.current = next;
                    setDraft(next);
                    void commit(next);
                  }}
                >
                  +
                </button>
              ) : null}
              {error ? <div style={{ color: colors.danger }}>{error}</div> : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

type ReminderChip = { minutes: number };

function reminderPlan(items: number[], fallback: number): ReminderPlan {
  if (items.length === 0) return { mode: "off" };
  if (items.length === 1 && items[0] === fallback) return { mode: "default" };
  return { mode: "offsets", offsets: items.map((value) => ({ value, unit: "minute" as const })) };
}

function reminderCaption(values: ReminderChip[]) {
  if (values.length === 0) return "";
  const labels = [...values].sort((left, right) => left.minutes - right.minutes).map((item) => minuteLabel(item.minutes));
  return `${labels.join(", ")} до`;
}

function unusedMinutes(current: ReminderChip[], fallback: number): number {
  const used = new Set(current.map((item) => item.minutes));
  if (!used.has(fallback) && fallback >= 1 && fallback <= 24 * 60) return fallback;
  for (let value = 5; value <= 24 * 60; value += 5) {
    if (!used.has(value)) return value;
  }
  return fallback;
}

function offsetPicture(rows: Reminder[], blockId: string | null, fallback: number) {
  const owned = rows.filter((row) => row.block_id === blockId && row.kind !== "rrule");
  if (owned.length === 0) return [{ minutes: fallback }];
  if (owned.length === 1 && owned[0].kind === "off") return [] as ReminderChip[];
  if (owned.length === 1 && owned[0].uses_default) return [{ minutes: fallback }];
  return owned
    .flatMap((row) => (row.kind === "offset" && row.offset_minutes ? [{ minutes: row.offset_minutes }] : []))
    .sort((left, right) => left.minutes - right.minutes);
}
