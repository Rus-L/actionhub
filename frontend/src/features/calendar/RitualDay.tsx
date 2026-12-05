import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { ApiError } from "../../api/client";
import { chooseRitual, clearRitual, closeRitual, readRitual, type RitualDay as RitualSnapshot } from "../../api/ritual";
import { taskDone } from "../../api/work";
import { todayIso, zonedStamp } from "../../shared/week";
import type { Palette } from "../../theme/tokens";
import { notifyWork } from "./refresh";

const KIND = { event: "событие", block: "блок", buffer: "буфер", road: "дорога" };

export function RitualDay({
  colors,
  fontSize,
  timeZone,
  onClose,
}: {
  colors: Palette;
  fontSize: number;
  timeZone: string;
  onClose: () => void;
}) {
  const [day, setDay] = useState<RitualSnapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    readRitual()
      .then((next) => {
        if (live) {
          setDay(next);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (live) setError(reason instanceof ApiError ? reason.message : "Не удалось открыть ритуал");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  async function apply(next: Promise<RitualSnapshot>) {
    setError("");
    try {
      const saved = await next;
      setDay(saved);
      notifyWork();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Не удалось записать ритуал");
    }
  }

  const text = { color: colors.text, fontFamily: "Roboto, sans-serif", fontSize };
  return createPortal(
    <div
      className="ritual-pop"
      role="dialog"
      aria-label="Ритуал"
      style={{
        position: "fixed",
        top: 72,
        right: 16,
        width: 360,
        maxWidth: "calc(100vw - 32px)",
        maxHeight: "calc(100vh - 88px)",
        overflow: "auto",
        zIndex: 30,
        background: colors.surface,
        color: colors.text,
        border: `1px solid ${colors.frame}`,
        borderRadius: 12,
        padding: 16,
        boxSizing: "border-box",
        fontFamily: "Roboto, sans-serif",
        fontSize,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <strong style={{ ...text, fontSize: fontSize + 2 }}>Ритуал</strong>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onClose} style={quiet(colors, fontSize)}>Закрыть</button>
      </div>
      {loading ? <p style={text}>Загрузка</p> : null}
      {error ? <p style={{ ...text, color: colors.danger }}>{error}</p> : null}
      {day ? (
        <>
          <p style={{ ...text, margin: "8px 0" }}>{day.local_date}</p>
          <Section title="Занято" colors={colors} fontSize={fontSize}>
            {day.occupied.length === 0 ? <p style={text}>День свободен</p> : day.occupied.map((row) => (
              <p key={`${row.kind}:${row.title}:${row.starts_at}`} style={{ ...text, margin: "4px 0" }}>
                {clock(row.starts_at, timeZone)}–{clock(row.ends_at, timeZone)} {KIND[row.kind]} {row.title}
              </p>
            ))}
          </Section>
          {day.occupied.length === 0 ? null : (
            <Section title="Свободно" colors={colors} fontSize={fontSize}>
              {day.free.map((row) => (
                <p key={`${row.starts_at}:${row.ends_at}`} style={{ ...text, margin: "4px 0" }}>
                  {clock(row.starts_at, timeZone)}–{clock(row.ends_at, timeZone)}
                </p>
              ))}
            </Section>
          )}
          <Section title="Утро" colors={colors} fontSize={fontSize}>
            {[1, 2, 3].map((position) => (
              <PickSlot
                key={position}
                position={position}
                day={day}
                colors={colors}
                fontSize={fontSize}
                timeZone={timeZone}
                onApply={apply}
              />
            ))}
          </Section>
          <Section title="Вечер" colors={colors} fontSize={fontSize}>
            {day.picks.length === 0 ? <p style={text}>В плане ничего не стоит</p> : day.picks.map((pick) => (
              <p key={pick.position} style={{ ...text, margin: "4px 0", textDecoration: taskDone(pick.status) ? "line-through" : "none" }}>
                {pick.title}{pick.starts_at ? ` ${clock(pick.starts_at, timeZone)}` : ""} · {taskDone(pick.status) ? "завершено" : "не завершено"}
              </p>
            ))}
            {day.closed_at ? (
              <p style={text}>День закрыт</p>
            ) : (
              <button type="button" onClick={() => void apply(closeRitual())} style={solid(colors, fontSize)}>Закрыть день</button>
            )}
          </Section>
        </>
      ) : null}
    </div>,
    document.body,
  );
}

function PickSlot({
  position,
  day,
  colors,
  fontSize,
  timeZone,
  onApply,
}: {
  position: number;
  day: RitualSnapshot;
  colors: Palette;
  fontSize: number;
  timeZone: string;
  onApply: (next: Promise<RitualSnapshot>) => Promise<void>;
}) {
  const pick = day.picks.find((item) => item.position === position);
  const [taskId, setTaskId] = useState(pick?.task_id ?? "");
  const [clockValue, setClockValue] = useState(pick?.starts_at ? clock(pick.starts_at, timeZone) : "");
  useEffect(() => {
    setTaskId(pick?.task_id ?? "");
    setClockValue(pick?.starts_at ? clock(pick.starts_at, timeZone) : "");
  }, [pick?.task_id, pick?.starts_at, timeZone]);
  const taken = new Set(day.picks.filter((item) => item.position !== position).map((item) => item.task_id));
  const options = day.tasks.filter((task) => task.id === taskId || !taken.has(task.id));
  if (pick && !options.some((task) => task.id === pick.task_id)) {
    options.unshift({ id: pick.task_id, title: pick.title, status: pick.status });
  }
  const field = {
    width: "100%",
    height: 32,
    color: colors.text,
    background: colors.background,
    border: `1px solid ${colors.outline}`,
    borderRadius: 8,
    fontFamily: "Roboto, sans-serif",
    fontSize,
    boxSizing: "border-box" as const,
  };
  return (
    <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
      <select aria-label={`Задача ${position}`} value={taskId} onChange={(event) => setTaskId(event.target.value)} style={field}>
        <option value="">Задача</option>
        {options.map((task) => (
          <option key={task.id} value={task.id}>{task.title}</option>
        ))}
      </select>
      <input aria-label={`Время ${position}`} type="time" value={clockValue} onChange={(event) => setClockValue(event.target.value)} style={field} />
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          style={solid(colors, fontSize)}
          onClick={() => {
            if (!taskId) return;
            const starts = clockValue ? zonedStamp(todayIso(timeZone), minutes(clockValue), timeZone) : null;
            void onApply(chooseRitual(position, taskId, starts));
          }}
        >
          Поставить
        </button>
        {pick ? (
          <button type="button" style={quiet(colors, fontSize)} onClick={() => void onApply(clearRitual(position))}>Снять</button>
        ) : null}
      </div>
    </div>
  );
}

function Section({
  title,
  colors,
  fontSize,
  children,
}: {
  title: string;
  colors: Palette;
  fontSize: number;
  children: ReactNode;
}) {
  return (
    <section style={{ marginTop: 12 }}>
      <h2 style={{ margin: "0 0 6px", color: colors.text, fontSize, fontFamily: "Roboto, sans-serif", fontWeight: 500 }}>{title}</h2>
      {children}
    </section>
  );
}

export function RitualButton({
  colors,
  fontSize,
  onPress,
}: {
  colors: { text: string; background: string; outline: string };
  fontSize: number;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label="Ритуал"
      onClick={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={{
        marginLeft: 4,
        height: 22,
        padding: "0 6px",
        borderRadius: 8,
        border: `1px solid ${colors.outline}`,
        background: colors.background,
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize: Math.max(11, fontSize - 1),
        cursor: "pointer",
      }}
    >
      Ритуал
    </button>
  );
}

function minutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function clock(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return `${hour}:${pick("minute")}`;
}

function solid(colors: Palette, fontSize: number) {
  return {
    height: 32,
    padding: "0 12px",
    border: 0,
    borderRadius: 8,
    background: colors.button,
    color: colors.onButton,
    fontFamily: "Roboto, sans-serif",
    fontSize,
    cursor: "pointer",
  };
}

function quiet(colors: Palette, fontSize: number) {
  return {
    height: 32,
    padding: "0 10px",
    border: 0,
    background: "transparent",
    color: colors.text,
    fontFamily: "Roboto, sans-serif",
    fontSize,
    cursor: "pointer",
  };
}

